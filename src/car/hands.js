import { Color3, DynamicTexture, Matrix, Mesh, PBRMaterial, Quaternion, Texture, Vector3, VertexBuffer, VertexData } from "@babylonjs/core";
import { lerp, smoothstep } from "../noise.js";
import { SKIN_SIZE } from "../pictureSize.js";
import { letGo } from "../memory.js";

// The driver's hands on the steering wheel, seen from the driver's seat: each
// hand grips the rim at ten to two and turns with it, and a bare forearm runs
// from the wrist down out of view. cabin.js shows them with the cockpit.
//
// The hand is Meta's "generic-hand" from the WebXR Input Profiles (MIT,
// public/assets/hands/LICENSE.md): a skinned right hand whose 25 joints are
// all children of one root, each placed in the hand's own space. Here each
// finger is bent at its three joints just enough to wrap a rim of the wheel's
// thickness, the thumb is laid along the rim (its pose searched for, so it
// rests on the rim rather than in the air), the skin is worked out once on
// the CPU and the result kept as a plain mesh (so it costs no more to draw
// than any other small mesh). The left hand is the same hand mirrored.
//
// The model has no picture of its own, only a tidy layout for one: the skin
// is painted into it once, when it loads, from the shape itself (nails on
// the fingertips, creases over the knuckles, a lighter palm, a faint mottle),
// with a matching relief map so the nails and creases catch the light.
//
// The forearm grows out of the wrist's own edge (the model is cut there along
// a clean line), so there is no seam: it starts as the wrist's exact shape and
// becomes an oval, slim at first and fuller toward the elbow.

const URL = "assets/hands/right.glb";
const SKIN = [0.5, 0.28, 0.175]; // linear: the skin's overall colour (for its glow)
const FINGER_R = 0.0095; // about half a finger's thickness
const THUMB_R = 0.0105; // ...and the thumb's
const DEG = Math.PI / 180;
const TEX = SKIN_SIZE; // the painted skin's size, in pixels
const tmp = new Vector3();
const tmp2 = new Vector3();
const tmp3 = new Vector3();
const tmp4 = new Vector3();
const tmp5 = new Vector3();
const tmp6 = new Vector3();

// Tuning, for the test pictures (window.__handTune overrides these).
const TUNE = { back: 40, knuckle: 0.3, scale: 0.95, shift: [0, 0, 0], grip: 30, tilt: 40, cavity: 2.5, inside: 0.45 };

// The model's wrist runs up +y (in its own space) and rounds off into an
// end cap above about 0.064: it is cut off flat at CUT, below that, and the
// forearm starts there.
const CUT = 0.062;
// The forearm (full sizes, m): across and front to back at its fullest
// (`swell`: it fills out between these distances from the wrist) and at
// the elbow.
const ARM = { wide: 0.076, thick: 0.062, swell: [0.04, 0.22], elbowWide: 0.07, elbowThick: 0.058 };
const ROWS = 18; // rings along the forearm

// The skin's colours (sRGB): the back of the hand, the palm, a flush (over
// the knuckles and in the fingertips) and the nails.
const PAINT = {
  back: [190, 141, 111],
  palm: [210, 160, 138],
  flush: [198, 116, 98],
  nail: [226, 182, 172],
  moon: [236, 208, 198],
  tip: [240, 226, 214],
};

// ---- The model file ------------------------------------------------------------

let loading = null;
function loadHand() {
  loading ??= fetch(URL)
    .then((r) => {
      if (!r.ok) throw new Error(`${URL}: ${r.status}`);
      return r.arrayBuffer();
    })
    .then((buf) => {
      const d = cutWrist(parseGlb(buf));
      d.paint = paintSkin(d);
      return d;
    });
  return loading;
}

// The parts of a .glb this needs: one skinned mesh and its joints.
function parseGlb(buf) {
  const dv = new DataView(buf);
  const jsonLen = dv.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jsonLen)));
  const binStart = 20 + jsonLen + 8;
  const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
  const TYPE = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
  const read = (i) => {
    const a = json.accessors[i];
    const v = json.bufferViews[a.bufferView];
    const start = binStart + (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const T = TYPE[a.componentType];
    return new T(buf.slice(start, start + a.count * SIZE[a.type] * T.BYTES_PER_ELEMENT));
  };
  const prim = json.meshes[0].primitives[0];
  const skin = json.skins[0];
  const joints = skin.joints.map((n) => {
    const node = json.nodes[n];
    return { name: node.name, t: Vector3.FromArray(node.translation ?? [0, 0, 0]), q: Quaternion.FromArray(node.rotation ?? [0, 0, 0, 1]) };
  });
  const ibm = read(skin.inverseBindMatrices);
  return {
    pos: read(prim.attributes.POSITION),
    nrm: read(prim.attributes.NORMAL),
    uv: read(prim.attributes.TEXCOORD_0),
    jnt: read(prim.attributes.JOINTS_0),
    wgt: read(prim.attributes.WEIGHTS_0),
    idx: read(prim.indices),
    joints,
    invBind: joints.map((_, k) => Matrix.FromArray(ibm, k * 16)),
  };
}

// Cuts the flared end off the wrist along the plane y = CUT: triangles across
// it are clipped (new corners where their edges cross it), so the wrist ends
// in a clean ring. `ring`: that ring's corners in order round the wrist, each
// a list of the vertices there (the model splits some where its picture's
// layout is cut).
function cutWrist(d) {
  const pos = [...d.pos];
  const nrm = [...d.nrm];
  const uv = [...d.uv];
  const jnt = [...d.jnt];
  const wgt = [...d.wgt];
  const above = (i) => pos[i * 3 + 1] - CUT;
  const made = new Map();
  const onCut = [];
  // A new corner where the edge from a (kept) to b (cut off) meets the plane.
  const cross = (a, b) => {
    const key = a < b ? `${a},${b}` : `${b},${a}`;
    if (made.has(key)) return made.get(key);
    const t = above(a) / (above(a) - above(b));
    const k = pos.length / 3;
    for (let c = 0; c < 3; c++) pos.push(lerp(pos[a * 3 + c], pos[b * 3 + c], t));
    pos[k * 3 + 1] = CUT;
    // (Facing straight out from the wrist, as the forearm will.)
    const n = [lerp(nrm[a * 3], nrm[b * 3], t), 0, lerp(nrm[a * 3 + 2], nrm[b * 3 + 2], t)];
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    nrm.push(n[0] / l, n[1] / l, n[2] / l);
    uv.push(lerp(uv[a * 2], uv[b * 2], t), lerp(uv[a * 2 + 1], uv[b * 2 + 1], t));
    for (let c = 0; c < 4; c++) {
      jnt.push(jnt[a * 4 + c]);
      wgt.push(wgt[a * 4 + c]);
    }
    made.set(key, k);
    onCut.push(k);
    return k;
  };
  const idx = [];
  for (let t = 0; t < d.idx.length; t += 3) {
    const tri = [d.idx[t], d.idx[t + 1], d.idx[t + 2]];
    const keep = tri.map((i) => above(i) <= 0);
    if (keep.every(Boolean)) {
      idx.push(...tri);
      continue;
    }
    if (!keep.some(Boolean)) continue;
    // What's left of it (in the same order round), in triangles.
    const poly = [];
    for (let e = 0; e < 3; e++) {
      const p = tri[e];
      const q = tri[(e + 1) % 3];
      if (keep[e]) poly.push(p);
      if (keep[e] !== keep[(e + 1) % 3]) poly.push(keep[e] ? cross(p, q) : cross(q, p));
    }
    for (let k = 1; k + 1 < poly.length; k++) idx.push(poly[0], poly[k], poly[k + 1]);
  }
  // The ring: corners at the same place together, in order round the wrist.
  const ring = [];
  for (const k of onCut) {
    const g = ring.find((r) => Math.abs(pos[r[0] * 3] - pos[k * 3]) < 1e-6 && Math.abs(pos[r[0] * 3 + 2] - pos[k * 3 + 2]) < 1e-6);
    if (g) g.push(k);
    else ring.push([k]);
  }
  let cx = 0, cz = 0;
  for (const r of ring) {
    cx += pos[r[0] * 3] / ring.length;
    cz += pos[r[0] * 3 + 2] / ring.length;
  }
  const angle = (r) => Math.atan2(pos[r[0] * 3 + 2] - cz, pos[r[0] * 3] - cx);
  ring.sort((a, b) => angle(a) - angle(b));
  return {
    ...d,
    pos: Float32Array.from(pos),
    nrm: Float32Array.from(nrm),
    uv: Float32Array.from(uv),
    jnt: Uint16Array.from(jnt),
    wgt: Float32Array.from(wgt),
    idx: Uint32Array.from(idx),
    ring,
  };
}

// ---- The skin's picture ------------------------------------------------------

// Smooth value noise (0..1) in 3D.
function hash3(x, y, z) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vnoise(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const fx = x - xi, fy = y - yi, fz = z - zi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz);
  const c = (i, j, k) => hash3(xi + i, yi + j, zi + k);
  const x00 = lerp(c(0, 0, 0), c(1, 0, 0), u), x10 = lerp(c(0, 1, 0), c(1, 1, 0), u);
  const x01 = lerp(c(0, 0, 1), c(1, 0, 1), u), x11 = lerp(c(0, 1, 1), c(1, 1, 1), u);
  return lerp(lerp(x00, x10, v), lerp(x01, x11, v), w);
}

// Paints the skin into the model's picture layout, from its shape at rest:
// the colour (sRGB), a relief map (the surface's tilt, for the light) and
// how shiny it is (green: roughness). Each pixel is worked out from the
// point of the hand it lands on, so the nails and creases sit exactly on
// the fingers whatever the layout.
function paintSkin(d) {
  const N = TEX;
  const J = d.joints;
  const at = (name) => J.findIndex((j) => j.name === name);
  const nv = d.pos.length / 3;
  // Each joint's own directions (WebXR: -z along the bone toward the
  // fingertip, +y the back of the hand, x across the finger).
  const ax = J.map((j) => ({
    o: j.t,
    x: new Vector3(1, 0, 0).rotateByQuaternionToRef(j.q, new Vector3()),
    y: new Vector3(0, 1, 0).rotateByQuaternionToRef(j.q, new Vector3()),
    z: new Vector3(0, 0, 1).rotateByQuaternionToRef(j.q, new Vector3()),
  }));
  const local = (k, x, y, z, out) => {
    const a = ax[k];
    const dx = x - a.o.x, dy = y - a.o.y, dz = z - a.o.z;
    out[0] = dx * a.x.x + dy * a.x.y + dz * a.x.z;
    out[1] = dx * a.y.x + dy * a.y.y + dz * a.y.z;
    out[2] = dx * a.z.x + dy * a.z.y + dz * a.z.z;
    return out;
  };
  // Each vertex's main joint, and how far round it faces the palm (from
  // that joint's back-of-the-hand direction: 1 palm, -1 back).
  const dom = new Uint8Array(nv);
  const palmy = new Float32Array(nv);
  for (let i = 0; i < nv; i++) {
    let best = -1;
    for (let k = 0; k < 4; k++) {
      if (d.wgt[i * 4 + k] > best) {
        best = d.wgt[i * 4 + k];
        dom[i] = d.jnt[i * 4 + k];
      }
    }
    const y = ax[dom[i]].y;
    palmy[i] = -(d.nrm[i * 3] * y.x + d.nrm[i * 3 + 1] * y.y + d.nrm[i * 3 + 2] * y.z);
  }
  // A finger's thickness at a joint: the middle distance of the skin it
  // carries from the bone.
  const l3 = [0, 0, 0];
  const radius = (k) => {
    const r = [];
    for (let i = 0; i < nv; i++) {
      if (dom[i] !== k) continue;
      local(k, d.pos[i * 3], d.pos[i * 3 + 1], d.pos[i * 3 + 2], l3);
      r.push(Math.hypot(l3[0], l3[1]));
    }
    r.sort((a, b) => a - b);
    return r.length ? r[r.length >> 1] : 0.008;
  };
  // What's painted where: a nail on each fingertip, creases over the
  // knuckles (kind 0: the big knuckle, 1: the middle one, 2: the last).
  const feats = [];
  for (const f of ["thumb", "index-finger", "middle-finger", "ring-finger", "pinky-finger"]) {
    const thumb = f === "thumb";
    const dj = at(`${f}-phalanx-distal`);
    const L = J[at(`${f}-tip`)].t.subtract(J[dj].t).length();
    const r = radius(dj);
    feats.push({ nail: true, j: dj, L, r, w: r * (thumb ? 0.7 : 0.66), s0: thumb ? 0.36 : 0.4, reach: L * 1.2 + r });
    const knuckles = thumb ? [["phalanx-proximal", 0], ["phalanx-distal", 2]] : [["phalanx-proximal", 0], ["phalanx-intermediate", 1], ["phalanx-distal", 2]];
    for (const [s, kind] of knuckles) {
      const j = at(`${f}-${s}`);
      const rk = radius(j);
      feats.push({ nail: false, j, kind, r: rk, reach: rk * 1.6 + 0.008 });
    }
  }

  const col = new Float32Array(N * N * 3);
  const hgt = new Float32Array(N * N);
  const rgh = new Float32Array(N * N);
  const filled = new Uint8Array(N * N);
  const lc = [0, 0, 0];
  const shade = (o, px, py, pz, palmV, near) => {
    // The back of the hand and the (lighter, pinker) palm.
    const pt = smoothstep(-0.15, 0.55, palmV);
    let r = lerp(PAINT.back[0], PAINT.palm[0], pt);
    let g = lerp(PAINT.back[1], PAINT.palm[1], pt);
    let b = lerp(PAINT.back[2], PAINT.palm[2], pt);
    // (A fine grain, pixel by pixel.)
    let h = hash3(Math.floor(px / 0.0004), Math.floor(py / 0.0004), Math.floor(pz / 0.0004)) * 0.00001;
    let rough = 0.55;
    let flush = 0, dark = 0, nailM = 0;
    let nr = 0, ng = 0, nb = 0;
    for (const f of near) {
      local(f.j, px, py, pz, lc);
      const [lx, ly, lz] = lc;
      if (f.nail) {
        const s = -lz / f.L; // 0 at the last joint, 1 at the fingertip
        const X = lx / f.w;
        if (s > 0.1 && s < 1.4 && Math.abs(lx) < f.r * 1.4) flush += 0.3 * smoothstep(0.5, 1.05, s) * (ly < 0 ? 1 : 0.35);
        if (ly > 0.2 * f.r && s > 0.15 && Math.abs(X) < 1.6) {
          const prox = f.s0 + 0.1 * X * X;
          const dist = 0.985 - 0.05 * X * X;
          // How far inside the nail's edge (m; less than 0 outside it).
          const e = Math.min((1 - Math.abs(X)) * f.w, (s - prox) * f.L, (dist - s) * f.L);
          const m = smoothstep(-0.0001, 0.00025, e);
          if (m > nailM) {
            // Pale half-moon at the base, white free edge at the tip.
            const moon = smoothstep(0.0019, 0.0009, (s - prox) * f.L) * (1 - smoothstep(0.45, 0.8, Math.abs(X)));
            const tip = smoothstep(0.0017, 0.0007, (dist - s) * f.L);
            nr = lerp(lerp(PAINT.nail[0], PAINT.moon[0], moon), PAINT.tip[0], tip);
            ng = lerp(lerp(PAINT.nail[1], PAINT.moon[1], moon), PAINT.tip[1], tip);
            nb = lerp(lerp(PAINT.nail[2], PAINT.moon[2], moon), PAINT.tip[2], tip);
            nailM = m;
          }
          // The nail stands a little proud; the fold of skin round it is a
          // touch darker and redder.
          h += 0.00024 * smoothstep(0, 0.0007, e);
          const fold = e < 0 ? 1 - smoothstep(0, 0.0007, -e) : 0;
          flush += 0.25 * fold;
          dark += 0.08 * fold;
          h -= 0.00006 * fold;
          rough = lerp(rough, 0.22, m);
        }
      } else if (ly > 0) {
        const top = smoothstep(0.15, 0.7, ly / f.r);
        if (f.kind === 0) {
          // The big knuckles: a soft flush.
          flush += 0.24 * Math.exp(-(lx * lx + lz * lz) / (2 * 0.0062 * 0.0062)) * top;
        } else {
          // Fine creases across the top of the middle and last knuckles.
          const band = f.kind === 1 ? 0.0062 : 0.0042;
          const gap = f.kind === 1 ? 0.0012 : 0.001;
          const amp = (1 - smoothstep(band * 0.4, band, Math.abs(lz))) * (1 - smoothstep(0.4, 0.85, Math.abs(lx) / f.r)) * top;
          if (amp > 0) {
            const u = lz + (0.9 * lx * lx) / f.r;
            const line = Math.pow(0.5 + 0.5 * Math.cos((2 * Math.PI * u) / gap), 5);
            flush += 0.2 * amp;
            dark += 0.15 * line * amp;
            h -= 0.00007 * line * amp;
            rough = lerp(rough, 0.62, amp);
          }
        }
      } else if (f.kind > 0) {
        // The creases on the palm side of each finger joint: two lines.
        const amp = (1 - smoothstep(0.5, 0.95, Math.abs(lx) / f.r)) * smoothstep(0.2, 0.6, -ly / f.r);
        const line = 1 - smoothstep(0.00015, 0.0004, Math.abs(Math.abs(lz + 0.0004) - 0.0007));
        dark += 0.13 * line * amp;
        h -= 0.00008 * line * amp;
      }
    }
    const fl = Math.min(0.45, flush);
    r = lerp(r, PAINT.flush[0], fl);
    g = lerp(g, PAINT.flush[1], fl);
    b = lerp(b, PAINT.flush[2], fl);
    r = lerp(r, nr, nailM);
    g = lerp(g, ng, nailM);
    b = lerp(b, nb, nailM);
    // A faint mottle, as real skin has.
    const mot = 1 - Math.min(0.3, dark) + (vnoise(px / 0.004, py / 0.004, pz / 0.004) - 0.5) * 0.07 + (vnoise(px / 0.0013, py / 0.0013, pz / 0.0013) - 0.5) * 0.035;
    o.r = r * mot;
    o.g = g * mot;
    o.b = b * mot;
    o.h = h;
    o.rough = rough;
  };

  // Every triangle, laid out flat in the picture: each pixel inside it.
  const { pos, nrm, uv, idx } = d;
  const o = { r: 0, g: 0, b: 0, h: 0, rough: 0 };
  let area3 = 0, area2 = 0;
  const ctr = new Vector3();
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    const x0 = uv[a * 2] * N, y0 = uv[a * 2 + 1] * N;
    const x1 = uv[b * 2] * N, y1 = uv[b * 2 + 1] * N;
    const x2 = uv[c * 2] * N, y2 = uv[c * 2 + 1] * N;
    const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
    if (Math.abs(area) < 1e-9) continue;
    const A = Vector3.FromArray(pos, a * 3), B = Vector3.FromArray(pos, b * 3), C = Vector3.FromArray(pos, c * 3);
    area3 += Vector3.Cross(B.subtract(A), C.subtract(A)).length() / 2;
    area2 += Math.abs(area) / 2;
    ctr.copyFrom(A).addInPlace(B).addInPlace(C).scaleInPlace(1 / 3);
    const rad = Math.max(Vector3.Distance(ctr, A), Vector3.Distance(ctr, B), Vector3.Distance(ctr, C));
    const near = feats.filter((f) => Vector3.Distance(ctr, J[f.j].t) < rad + f.reach);
    const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2))), maxX = Math.min(N - 1, Math.ceil(Math.max(x0, x1, x2)));
    const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2))), maxY = Math.min(N - 1, Math.ceil(Math.max(y0, y1, y2)));
    for (let py = minY; py <= maxY; py++) {
      for (let px = minX; px <= maxX; px++) {
        const sx = px + 0.5, sy = py + 0.5;
        const w1 = ((sx - x0) * (y2 - y0) - (x2 - x0) * (sy - y0)) / area;
        const w2 = ((x1 - x0) * (sy - y0) - (sx - x0) * (y1 - y0)) / area;
        const w0 = 1 - w1 - w2;
        if (w0 < -1e-4 || w1 < -1e-4 || w2 < -1e-4) continue;
        const p = py * N + px;
        const X = A.x * w0 + B.x * w1 + C.x * w2;
        const Y = A.y * w0 + B.y * w1 + C.y * w2;
        const Z = A.z * w0 + B.z * w1 + C.z * w2;
        shade(o, X, Y, Z, palmy[a] * w0 + palmy[b] * w1 + palmy[c] * w2, near);
        col[p * 3] = o.r;
        col[p * 3 + 1] = o.g;
        col[p * 3 + 2] = o.b;
        hgt[p] = o.h;
        rgh[p] = o.rough;
        filled[p] = 1;
      }
    }
  }
  // Spread the edges outward a few pixels (so the picture's blurred, smaller
  // copies don't pick up the empty space between the pieces), then the rest
  // plain skin. (Only the pixels along the edge each time.)
  const NN = N * N;
  const mark = new Uint8Array(NN);
  let front = [];
  const near4 = (p, k) => (k === 0 ? (p % N > 0 ? p - 1 : -1) : k === 1 ? (p % N < N - 1 ? p + 1 : -1) : k === 2 ? p - N : p + N < NN ? p + N : -1);
  for (let p = 0; p < NN; p++) {
    if (filled[p]) continue;
    for (let k = 0; k < 4; k++) {
      const q = near4(p, k);
      if (q >= 0 && filled[q]) {
        front.push(p);
        mark[p] = 1;
        break;
      }
    }
  }
  for (let pass = 0; pass < 8 && front.length; pass++) {
    const vals = new Float32Array(front.length * 5);
    for (let i = 0; i < front.length; i++) {
      const p = front[i];
      let n = 0;
      for (let k = 0; k < 4; k++) {
        const q = near4(p, k);
        if (q < 0 || !filled[q]) continue;
        n++;
        vals[i * 5] += col[q * 3];
        vals[i * 5 + 1] += col[q * 3 + 1];
        vals[i * 5 + 2] += col[q * 3 + 2];
        vals[i * 5 + 3] += hgt[q];
        vals[i * 5 + 4] += rgh[q];
      }
      for (let c = 0; c < 5; c++) vals[i * 5 + c] /= n;
    }
    const next = [];
    for (let i = 0; i < front.length; i++) {
      const p = front[i];
      col[p * 3] = vals[i * 5];
      col[p * 3 + 1] = vals[i * 5 + 1];
      col[p * 3 + 2] = vals[i * 5 + 2];
      hgt[p] = vals[i * 5 + 3];
      rgh[p] = vals[i * 5 + 4];
      filled[p] = 1;
    }
    for (const p of front) {
      for (let k = 0; k < 4; k++) {
        const q = near4(p, k);
        if (q >= 0 && !filled[q] && !mark[q]) {
          mark[q] = 1;
          next.push(q);
        }
      }
    }
    front = next;
  }
  const color = new Uint8ClampedArray(N * N * 4);
  const normal = new Uint8ClampedArray(N * N * 4);
  const rough = new Uint8ClampedArray(N * N * 4);
  // (m of the hand's surface per pixel, for the relief's slopes)
  const mpp = Math.sqrt(area3 / Math.max(1e-9, area2));
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const p = y * N + x;
      const q = p * 4;
      color[q + 3] = normal[q + 3] = rough[q + 3] = 255;
      if (!filled[p]) {
        color[q] = PAINT.back[0];
        color[q + 1] = PAINT.back[1];
        color[q + 2] = PAINT.back[2];
        normal[q] = normal[q + 1] = 128;
        normal[q + 2] = 255;
        rough[q + 1] = 0.55 * 255;
        continue;
      }
      color[q] = col[p * 3];
      color[q + 1] = col[p * 3 + 1];
      color[q + 2] = col[p * 3 + 2];
      const hx = (hgt[y * N + Math.min(N - 1, x + 1)] - hgt[y * N + Math.max(0, x - 1)]) / (2 * mpp);
      const hy = (hgt[Math.min(N - 1, y + 1) * N + x] - hgt[Math.max(0, y - 1) * N + x]) / (2 * mpp);
      const l = Math.sqrt(hx * hx + hy * hy + 1);
      normal[q] = (0.5 - (0.5 * hx) / l) * 255;
      normal[q + 1] = (0.5 + (0.5 * hy) / l) * 255;
      normal[q + 2] = (0.5 + 0.5 / l) * 255;
      rough[q + 1] = rgh[p] * 255; // (red and blue stay 0: not metal)
    }
  }
  return { color, normal, rough };
}

// The painted colour (sRGB, 0..255) round a point of the layout.
function sampleColor(paint, u, v) {
  const N = TEX;
  const cx = Math.round(u * N - 0.5), cy = Math.round(v * N - 0.5);
  const s = [0, 0, 0];
  let n = 0;
  for (let y = cy - 1; y <= cy + 1; y++) {
    for (let x = cx - 1; x <= cx + 1; x++) {
      if (x < 0 || y < 0 || x >= N || y >= N) continue;
      const p = (y * N + x) * 4;
      s[0] += paint.color[p];
      s[1] += paint.color[p + 1];
      s[2] += paint.color[p + 2];
      n++;
    }
  }
  return s.map((c) => c / Math.max(1, n));
}
const toLinear = (c) => Math.pow((c / 255 + 0.055) / 1.055, 2.4);

// ---- Posing ----------------------------------------------------------------------

// The thumb's pose found for each wheel (they're all searched the same way).
const thumbs = new Map();

// The hand gripping a rim of tube radius `rt` on a wheel of radius `R` (to
// the middle of the tube), in a frame where the rim's tube runs along +z
// through the origin, +x points away from the wheel's middle and +y toward
// the driver (as cabin.js gives it). `rim`: for a rim that isn't round, its
// middle line nearby and the wheel's middle, in that frame. Returns the mesh
// and its wrist.
function buildHand(scene, data, rt, R, rim) {
  const tune = { ...TUNE, ...(typeof window !== "undefined" ? window.__handTune : null) };
  const J = data.joints;
  const at = (name) => J.findIndex((j) => j.name === name);
  const P = J.map((j) => j.t.clone());
  const Q = J.map((j) => j.q.clone());

  // The hand's own directions: across the knuckles (index to little finger),
  // out of the palm (the side the thumb rests on) and along the fingers.
  const knuckle = (f) => J[at(`${f}-phalanx-proximal`)].t;
  const across = knuckle("pinky-finger").subtract(knuckle("index-finger")).normalize();
  const midProx = knuckle("middle-finger");
  const along0 = J[at("middle-finger-phalanx-intermediate")].t.subtract(midProx).normalize();
  const palm = Vector3.Cross(across, along0).normalize();
  if (Vector3.Dot(J[at("thumb-tip")].t.subtract(midProx), palm) < 0) palm.scaleInPlace(-1);
  const along = Vector3.Cross(palm, across).normalize();
  if (Vector3.Dot(along, along0) < 0) along.scaleInPlace(-1);

  // Bends a chain of joints: bends[k] radians at joint k, about axisFor(k)
  // (in the rest pose; it turns with the joints before it).
  const curl = (chain, bends, axisFor, C0) => {
    const ids = chain.map(at);
    let C = C0 ?? Quaternion.Identity();
    for (let k = 0; k < ids.length; k++) {
      const i = ids[k];
      if (k > 0) {
        const prev = ids[k - 1];
        P[i] = P[prev].add(J[i].t.subtract(J[prev].t).rotateByQuaternionToRef(C, new Vector3()));
      }
      if (bends[k]) C = Quaternion.RotationAxis(axisFor(k, ids).rotateByQuaternionToRef(C, new Vector3()).normalize(), bends[k]).multiply(C);
      Q[i] = C.multiply(J[i].q);
    }
  };
  const bendAxis = (k, ids) => Vector3.Cross(J[ids[k + 1]].t.subtract(J[ids[k]].t).normalize(), palm).normalize();

  // Each finger round a circle of radius rho (rim plus half a finger): a joint
  // turns by half the lengths of the bones either side over rho, which keeps
  // every bone a tangent; the knuckle turns a little more, so the palm wraps too.
  const rho = rt + FINGER_R;
  const centres = [];
  for (const f of ["index-finger", "middle-finger", "ring-finger", "pinky-finger"]) {
    const chain = ["metacarpal", "phalanx-proximal", "phalanx-intermediate", "phalanx-distal", "tip"].map((s) => `${f}-${s}`);
    const L = [1, 2, 3].map((k) => J[at(chain[k + 1])].t.subtract(J[at(chain[k])].t).length());
    curl(chain, [0, L[0] / (2 * rho) + tune.knuckle, (L[0] + L[1]) / (2 * rho), (L[1] + L[2]) / (2 * rho)], bendAxis);
    // This finger's circle: off the middle of its first bone, on the side it turns toward.
    const a = P[at(chain[1])];
    const b = P[at(chain[2])];
    const seg = b.subtract(a).normalize();
    const axis = bendAxis(1, chain.map(at));
    const toward = Vector3.Cross(axis, seg).normalize();
    centres.push(a.add(b).scale(0.5).add(toward.scale(rho)));
  }
  const centre = centres.reduce((s, c) => s.addInPlace(c), new Vector3()).scaleInPlace(1 / centres.length);

  // Into the rim's frame: the grip's middle on the rim, index finger at the
  // top, the back of the hand out and toward the driver (`back` degrees round
  // from straight out), the fingers over the far side of the rim.
  const back = tune.back * DEG;
  const T = {
    along: new Vector3(Math.sin(back), -Math.cos(back), 0),
    palm: new Vector3(-Math.cos(back), -Math.sin(back), 0),
    across: new Vector3(0, 0, -1),
  };
  // Slanted across the rim, so the wrist leans down toward the elbow.
  const tl = tune.tilt * DEG;
  const al = T.along.scale(Math.cos(tl)).subtract(T.across.scale(Math.sin(tl)));
  T.across = T.across.scale(Math.cos(tl)).add(T.along.scale(Math.sin(tl)));
  T.along = al;
  const shift = Vector3.FromArray(tune.shift);
  const place = (p, out, isNormal) => {
    const d = isNormal ? p : p.subtract(centre).scaleInPlace(tune.scale);
    const a = Vector3.Dot(d, along);
    const b = Vector3.Dot(d, palm);
    const c = Vector3.Dot(d, across);
    out.set(T.along.x * a + T.palm.x * b + T.across.x * c, T.along.y * a + T.palm.y * b + T.across.y * c, T.along.z * a + T.palm.z * b + T.across.z * c);
    if (!isNormal) out.addInPlace(shift);
    return out;
  };

  // The thumb: laid along the rim on the driver's side, touching it. It
  // swings and rolls at its base and bends at its three joints (each about
  // its own bending axis); the pose is searched for once per wheel.
  const thumb = ["thumb-metacarpal", "thumb-phalanx-proximal", "thumb-phalanx-distal", "thumb-tip"];
  const tIds = thumb.map(at);
  const own = (k, ids) => new Vector3(-1, 0, 0).rotateByQuaternionToRef(J[ids[k]].q, new Vector3());
  const bone0 = J[tIds[1]].t.subtract(J[tIds[0]].t).normalize();
  const setThumb = (x) =>
    curl(thumb, [x[2], x[3], x[4], 0], own, Quaternion.RotationAxis(palm, x[0]).multiply(Quaternion.RotationAxis(bone0, x[1])));
  const fingers = ["index-finger", "middle-finger"].flatMap((f) => ["phalanx-intermediate", "phalanx-distal", "tip"].map((s) => place(P[at(`${f}-${s}`)], new Vector3(), false)));
  if (rim) setThumb(findThumb(setThumb, P, tIds, place, rt, R, tune, fingers, rim));
  else {
    const key = `${rt.toFixed(4)} ${R.toFixed(4)} ${JSON.stringify(tune)}`;
    if (!thumbs.has(key)) thumbs.set(key, findThumb(setThumb, P, tIds, place, rt, R, tune, fingers));
    setThumb(thumbs.get(key));
  }

  // Skin the mesh in the new pose.
  const skinM = J.map((_, k) => data.invBind[k].multiply(Matrix.Compose(Vector3.One(), Q[k], P[k])));
  const n = data.pos.length / 3;
  const pos = new Float32Array(n * 3);
  const nrm = new Float32Array(n * 3);
  const v = new Vector3();
  const vn = new Vector3();
  const o = new Vector3();
  const on = new Vector3();
  for (let i = 0; i < n; i++) {
    let px = 0, py = 0, pz = 0, nx = 0, ny = 0, nz = 0;
    v.set(data.pos[i * 3], data.pos[i * 3 + 1], data.pos[i * 3 + 2]);
    vn.set(data.nrm[i * 3], data.nrm[i * 3 + 1], data.nrm[i * 3 + 2]);
    for (let k = 0; k < 4; k++) {
      const w = data.wgt[i * 4 + k];
      if (!w) continue;
      const M = skinM[data.jnt[i * 4 + k]];
      Vector3.TransformCoordinatesToRef(v, M, o);
      Vector3.TransformNormalToRef(vn, M, on);
      px += o.x * w; py += o.y * w; pz += o.z * w;
      nx += on.x * w; ny += on.y * w; nz += on.z * w;
    }
    pos[i * 3] = px; pos[i * 3 + 1] = py; pos[i * 3 + 2] = pz;
    const l = Math.hypot(nx, ny, nz) || 1;
    nrm[i * 3] = nx / l; nrm[i * 3 + 1] = ny / l; nrm[i * 3 + 2] = nz / l;
  }
  for (let i = 0; i < n; i++) {
    v.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
    place(v, o, false);
    pos[i * 3] = o.x; pos[i * 3 + 1] = o.y; pos[i * 3 + 2] = o.z;
    vn.set(nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]);
    place(vn, on, true);
    nrm[i * 3] = on.x; nrm[i * 3 + 1] = on.y; nrm[i * 3 + 2] = on.z;
  }
  // A little shade in the creases (where the surface bends inward) and on
  // the inside of the grip, next to the rim: baked into the vertex colours,
  // so it costs nothing to draw.
  const idxIn = data.idx;
  const cav = new Float32Array(n);
  const cnt = new Float32Array(n);
  const edge = (i, j) => {
    const dx = pos[j * 3] - pos[i * 3], dy = pos[j * 3 + 1] - pos[i * 3 + 1], dz = pos[j * 3 + 2] - pos[i * 3 + 2];
    const l = Math.hypot(dx, dy, dz) || 1;
    cav[i] += (dx * nrm[i * 3] + dy * nrm[i * 3 + 1] + dz * nrm[i * 3 + 2]) / l;
    cnt[i]++;
  };
  for (let t = 0; t < idxIn.length; t += 3) {
    const a = idxIn[t], b = idxIn[t + 1], c = idxIn[t + 2];
    edge(a, b); edge(b, a); edge(b, c); edge(c, b); edge(c, a); edge(a, c);
  }
  const col = new Float32Array(n * 4);
  let shade = 0;
  for (let i = 0; i < n; i++) {
    const crease = Math.max(0, cav[i] / (cnt[i] || 1)) * tune.cavity;
    const d = Math.hypot(pos[i * 3], pos[i * 3 + 1]); // from the rim's middle
    const near = Math.min(1, Math.max(0, (rt + 0.016 - d) / 0.012));
    const s = Math.max(0.45, 1 - crease - near * tune.inside);
    shade += s / n;
    col[i * 4] = s; col[i * 4 + 1] = s * (0.97 + 0.03 * s); col[i * 4 + 2] = s * (0.95 + 0.05 * s); col[i * 4 + 3] = 1;
  }
  // The painted skin's layout (the picture's rows run the other way up).
  const uvs = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    uvs[i * 2] = data.uv[i * 2];
    uvs[i * 2 + 1] = 1 - data.uv[i * 2 + 1];
  }

  // The two frames must have the same handedness, or this would be a left hand.
  const det = Vector3.Dot(Vector3.Cross(along, palm), across) * Vector3.Dot(Vector3.Cross(T.along, T.palm), T.across);
  // (glTF winds its triangles the other way round from Babylon; a mirror flips it back.)
  const idx = new Uint32Array(data.idx.length);
  for (let i = 0; i < idx.length; i += 3) {
    idx[i] = data.idx[i];
    idx[i + 1] = data.idx[det > 0 ? i + 2 : i + 1];
    idx[i + 2] = data.idx[det > 0 ? i + 1 : i + 2];
  }
  const hand = new Mesh("hand", scene);
  const vd = new VertexData();
  vd.positions = pos;
  vd.normals = nrm;
  vd.indices = idx;
  vd.colors = col;
  vd.uvs = uvs;
  vd.applyToMesh(hand);
  // The wrist's cut edge, where the forearm grows from: each corner's place,
  // its surface's direction, its colour (painted, times its shade); and
  // which ways are up the arm and across the wrist.
  const ring = data.ring.map((g) => {
    const i = g[0];
    const nn = new Vector3();
    for (const k of g) nn.addInPlace(Vector3.FromArray(nrm, k * 3));
    const paint = sampleColor(data.paint, data.uv[i * 2], data.uv[i * 2 + 1]).map(toLinear);
    return { p: Vector3.FromArray(pos, i * 3), n: nn.normalize(), paint, shade: col[i * 4] };
  });
  const up = place(new Vector3(0, 1, 0), new Vector3(), true);
  const acrossOut = place(across, new Vector3(), true);
  return { hand, ring, up, across: acrossOut, det, shade };
}

// Searches for the thumb's pose: its middle and tip resting on the rim's
// driver-side face and pointing on up it (toward 12 o'clock, as a thumb
// lies on a wheel), its base clear of it, and clear of the fingers. `set(x)`
// poses it (x: swing, roll, then its three bends); P: the joints' places.
// The rim is round (radius R, its middle at -R along x) unless `rim` gives
// its middle line (segments [a, b]) and the wheel's middle (c).
function findThumb(set, P, ids, place, rt, R, tune, fingers, rim) {
  const lo = [-1.0, -0.8, -0.4, -0.2, -0.15];
  const hi = [1.6, 0.8, 0.9, 1.0, 1.3];
  const rhoT = rt + THUMB_R * tune.scale;
  const q = new Vector3();
  const s = new Vector3();
  const W = [0.15, 0.3, 0.7, 1, 1, 1];
  const c = rim ? rim.c : new Vector3(-R, 0, 0);
  const Rc = Math.hypot(c.x, c.z);
  // For a point: its distance from the rim's middle line, how far round the
  // tube toward the driver, and how far round the wheel (along the rim).
  const res = [0, 0, 0];
  const toRim = (p) => {
    let nx, ny, nz, d2;
    if (!rim) {
      const k = R / (Math.hypot(p.x + R, p.z) || 1);
      nx = -R + (p.x + R) * k;
      ny = 0;
      nz = p.z * k;
    } else {
      d2 = Infinity;
      for (const [a, b] of rim.segs) {
        const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
        const t = Math.min(1, Math.max(0, ((p.x - a.x) * abx + (p.y - a.y) * aby + (p.z - a.z) * abz) / (abx * abx + aby * aby + abz * abz || 1)));
        const x = a.x + abx * t, y = a.y + aby * t, z = a.z + abz * t;
        const e = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y) + (p.z - z) * (p.z - z);
        if (e < d2) {
          d2 = e;
          nx = x; ny = y; nz = z;
        }
      }
    }
    const ox = nx - c.x, oz = nz - c.z;
    const rad = ((p.x - nx) * ox + (p.z - nz) * oz) / (Math.hypot(ox, oz) || 1);
    res[0] = Math.hypot(p.x - nx, p.y - ny, p.z - nz);
    res[1] = Math.atan2(p.y - ny, rad);
    res[2] = Math.atan2(p.z - c.z, p.x - c.x) * Rc;
    return res;
  };
  const cost = (x) => {
    set(x);
    let e = 0;
    const rise = -toRim(place(P[ids[1]], q, false))[2] + toRim(place(P[ids[3]], q, false))[2];
    if (rise < 0.03) e += 0.02 * (0.03 - rise) * (0.03 - rise);
    for (let k = 0; k < 6; k++) {
      const a = P[ids[k >> 1]], b = P[ids[(k + 1) >> 1]];
      s.copyFrom(a).addInPlace(b).scaleInPlace(0.5); // (even k: half way; odd: the joint)
      place(s, q, false);
      const [dd, th] = toRim(q);
      const want = rhoT + (k <= 1 ? 0.006 : 0); // (the ball of the thumb is thicker)
      e += W[k] * (dd - want) * (dd - want);
      if (dd < want - 0.001) e += 30 * (want - 0.001 - dd) * (want - 0.001 - dd);
      if (k >= 3) {
        const out = Math.max(0, 0.75 - th, th - 2.1);
        e += 2e-4 * out * out;
      }
      if (k >= 2) {
        for (const c of fingers) {
          const cd = Vector3.Distance(q, c);
          if (cd < 0.019) e += 4 * (0.019 - cd) * (0.019 - cd);
        }
      }
    }
    return e + 3e-6 * (x[1] * x[1] + x[2] * x[2] + x[3] * x[3] + x[4] * x[4]);
  };
  // A coarse look over all of it, then closer round the best.
  let best = null;
  let bestE = Infinity;
  const steps = [9, 3, 4, 4, 4];
  const x = [0, 0, 0, 0, 0];
  const walk = (k) => {
    if (k === 5) {
      const e = cost(x);
      if (e < bestE) {
        bestE = e;
        best = [...x];
      }
      return;
    }
    for (let i = 0; i < steps[k]; i++) {
      x[k] = lo[k] + ((hi[k] - lo[k]) * i) / (steps[k] - 1);
      walk(k + 1);
    }
  };
  walk(0);
  for (const step of [0.12, 0.05, 0.02]) {
    for (let pass = 0, better = true; better && pass < 30; pass++) {
      better = false;
      for (let k = 0; k < 5; k++) {
        for (const dir of [-1, 1]) {
          const y = [...best];
          y[k] = Math.min(hi[k], Math.max(lo[k], y[k] + dir * step));
          const e = cost(y);
          if (e < bestE) {
            bestE = e;
            best = y;
            better = true;
          }
        }
      }
    }
  }
  return best;
}

// The middle line of a rim that isn't round, from its model's points (in
// the wheel's space; `centre`, `a` toward the driver, `u` up, `r` right):
// every 4 degrees round, the middle of the rim's tube there (the outermost
// points, not the spokes), with half its thickness.
function rimLine(points, centre, a, u, r) {
  const BINS = 90;
  const bins = Array.from({ length: BINS }, () => []);
  let far = 0;
  const d = new Vector3();
  for (const p of points) {
    p.subtractToRef(centre, d);
    const x = Vector3.Dot(d, r), y = Vector3.Dot(d, u);
    const off = Math.hypot(x, y);
    far = Math.max(far, off);
    const ang = Math.atan2(y, x);
    bins[Math.min(BINS - 1, Math.floor(((ang + Math.PI) / (2 * Math.PI)) * BINS))].push([Vector3.Dot(d, a), off]);
  }
  const line = [];
  bins.forEach((b, k) => {
    let top = 0;
    for (const [, o] of b) top = Math.max(top, o);
    const tube = b.filter(([, o]) => o > top - 0.05 && o > far * 0.5);
    if (!tube.length) return;
    let low = Infinity, al = 0;
    for (const [x, o] of tube) {
      low = Math.min(low, o);
      al += x / tube.length;
    }
    const mid = (top + low) / 2;
    const ang = ((k + 0.5) / BINS) * 2 * Math.PI - Math.PI;
    line.push({ ang, half: (top - low) / 2, p: centre.add(a.scale(al)).add(r.scale(Math.cos(ang) * mid)).add(u.scale(Math.sin(ang) * mid)) });
  });
  return line;
}

// The point of a rim's line at an angle round, and the way it runs there
// (toward larger angles).
function lineAt(line, ang) {
  for (let i = 0; i < line.length; i++) {
    const A = line[i], B = line[(i + 1) % line.length];
    const a1 = B.ang > A.ang ? B.ang : B.ang + 2 * Math.PI;
    const t = ang >= A.ang ? ang : ang + 2 * Math.PI;
    if (t >= A.ang && t <= a1) {
      const f = (t - A.ang) / (a1 - A.ang || 1);
      return { p: Vector3.Lerp(A.p, B.p, f), dir: B.p.subtract(A.p).normalize() };
    }
  }
  return { p: line[0].p, dir: line[1].p.subtract(line[0].p).normalize() };
}

// ---- The forearm -------------------------------------------------------------------

// A tube of ROWS rings of n corners (placed every frame by Hands.update).
function makeArm(scene, n) {
  const arm = new Mesh("handArm", scene);
  const idx = [];
  for (let r = 0; r + 1 < ROWS; r++) {
    for (let i = 0; i < n; i++) {
      const a = r * n + i, b = r * n + ((i + 1) % n), c = (r + 1) * n + ((i + 1) % n), d = (r + 1) * n + i;
      idx.push(a, b, c, a, c, d);
    }
  }
  const vd = new VertexData();
  vd.positions = new Float32Array(ROWS * n * 3);
  vd.normals = new Float32Array(ROWS * n * 3);
  vd.colors = new Float32Array(ROWS * n * 4).fill(1);
  vd.indices = idx;
  vd.applyToMesh(arm, true);
  return arm;
}

// The rings' places along the forearm (0 at the wrist, 1 at the elbow):
// closer together near the wrist, where its shape changes.
const ROW_T = Array.from({ length: ROWS }, (_, r) => Math.pow(r / (ROWS - 1), 1.7));

export class Hands {
  constructor(scene) {
    this.scene = scene;
    const m = new PBRMaterial("handSkin", scene);
    m.albedoColor = new Color3(...SKIN);
    m.metallic = 0;
    m.roughness = 0.55;
    // (A little of their own light: under the roof they'd be in deep shade.)
    m.emissiveColor = new Color3(...SKIN).scale(0.06);
    this.mat = m;
    // The forearms: plain skin, its colour in their vertices.
    const a = new PBRMaterial("handArmSkin", scene);
    a.albedoColor = Color3.White();
    a.metallic = 0;
    a.roughness = 0.55;
    a.emissiveColor = m.emissiveColor.clone();
    a.backFaceCulling = false;
    this.armMat = a;
    this.sides = [];
    this.shown = false;
    this.body = null;
    this.data = null;
    this._wanted = null;
    loadHand()
      .then((d) => {
        this.data = d;
        this._skin(d.paint);
        if (this._wanted) this.attach(this._wanted);
      })
      .catch((err) => console.warn("Hands did not load", err));
  }

  // The painted skin onto the hands' material.
  _skin(paint) {
    const tex = (name, px, srgb) => {
      const t = new DynamicTexture(name, { width: TEX, height: TEX }, this.scene, true, Texture.TRILINEAR_SAMPLINGMODE);
      t.getContext().putImageData(new ImageData(px, TEX, TEX), 0, 0);
      t.update(true);
      letGo(t);
      t.gammaSpace = srgb;
      t.wrapU = t.wrapV = Texture.CLAMP_ADDRESSMODE;
      return t;
    };
    const m = this.mat;
    m.albedoColor = Color3.White();
    m.albedoTexture = tex("handSkinColour", paint.color, true);
    m.bumpTexture = tex("handSkinRelief", paint.normal, false);
    m.bumpTexture.level = 1;
    m.metallicTexture = tex("handSkinShine", paint.rough, false);
    m.useRoughnessFromMetallicTextureGreen = true;
    m.useMetallnessFromMetallicTextureBlue = true;
    m.useRoughnessFromMetallicTextureAlpha = false;
    m.metallic = 1;
    m.roughness = 1;
  }

  // Hold the wheel. `node`: what spins with it. In its space: `centre` of the
  // rim, `axis` (toward the driver), `top` (12 o'clock), `R` (to the middle of
  // the rim's tube) and `rt` (the tube's radius). `body`: the vehicle's body,
  // `eye` the driver's eye in it; `group`: rendering group (1 with the kit).
  // `rimPoints` (optional): the points of a rim that isn't round, in the
  // same space; the hands then hold it where it really is.
  // (If the hand model is still loading, they take hold when it arrives.)
  attach(opts) {
    this.detach();
    this._wanted = opts;
    if (!this.data) return;
    const { node, centre, axis, top, R, rt, body, eye, group } = opts;
    this.body = body;
    const a = axis.clone().normalize();
    const u = top.subtract(a.scale(Vector3.Dot(top, a))).normalize();
    const r = Vector3.Cross(u, a).normalize();
    node.computeWorldMatrix(true);
    const nodeWorld = node.getWorldMatrix();
    const invBody = Matrix.Invert(body.computeWorldMatrix(true));
    const tune = { ...TUNE, ...(typeof window !== "undefined" ? window.__handTune : null) };
    const g = tune.grip * DEG;
    const line = opts.rimPoints ? rimLine(opts.rimPoints, centre, a, u, r) : null;
    // (Its tube's thickness, if it's measured and believable.)
    const tube = line ? line.map((l) => l.half).sort((x, y) => x - y)[line.length >> 1] : 0;
    const rtUse = tube > 0.01 && tube < 0.03 ? tube : rt;
    this.rt = rtUse;
    for (const s of [1, -1]) {
      // Ten to two: `grip` degrees up from quarter to three. The tangent runs
      // up the rim toward 12 on both sides (so the index finger is on top).
      let out = r.scale(s * Math.cos(g)).add(u.scale(Math.sin(g)));
      let tan = u.scale(Math.cos(g)).subtract(r.scale(s * Math.sin(g)));
      let at = centre.add(out.scale(R));
      let rimHere = null;
      if (line) {
        // On a rim that isn't round: where it really is at that angle, and
        // which way it runs there.
        const hold = lineAt(line, Math.atan2(Vector3.Dot(out, u), Vector3.Dot(out, r)));
        at = hold.p;
        const d = at.subtract(centre);
        out = d.subtract(a.scale(Vector3.Dot(d, a))).normalize();
        tan = hold.dir.scale(s);
        tan = tan.subtract(a.scale(Vector3.Dot(tan, a))).subtract(out.scale(Vector3.Dot(tan, out))).normalize();
      }
      // Into the wheel's space: x out from the middle, y toward the driver,
      // z up the rim. (Mirrored for the other hand: a left hand, not a copy.)
      const M = Matrix.FromValues(out.x, out.y, out.z, 0, a.x, a.y, a.z, 0, tan.x, tan.y, tan.z, 0, at.x, at.y, at.z, 1);
      if (line) {
        // The rim's line near the hand, in the hand's frame.
        const inv = Matrix.Invert(M);
        const pts = line.map((l) => Vector3.TransformCoordinates(l.p, inv));
        const segs = [];
        for (let i = 0; i < pts.length; i++) {
          const p = pts[i], q = pts[(i + 1) % pts.length];
          if (p.length() < 0.25 || q.length() < 0.25) segs.push([p, q]);
        }
        rimHere = { segs, c: Vector3.TransformCoordinates(centre, inv) };
      }
      const built = buildHand(this.scene, this.data, rtUse, R, rimHere);
      const { hand, det, shade } = built;
      this.det = det;
      hand.bakeTransformIntoVertices(M);
      hand.parent = node;
      hand.material = this.mat;
      hand.isPickable = false;
      hand.renderingGroupId = group;
      hand.alwaysSelectAsActiveMesh = true;
      // Which side it's on, from where the grip is in the body (+x is the car's right).
      const xBody = Vector3.TransformCoordinates(Vector3.TransformCoordinates(at, nodeWorld), invBody).x;
      // The elbow: low beside the seat, out of view.
      const elbow = new Vector3(eye.x + Math.sign(xBody || s) * 0.24, eye.y - 0.55, eye.z - 0.08);
      // The wrist's edge in the hand's own space, and each corner of it
      // measured from the wrist's middle: across (a), front to back (b) and
      // along the arm (h), and the same for its surface's direction.
      const up = Vector3.TransformNormal(built.up, M).normalize();
      const ring = built.ring.map((c) => ({ ...c, p: Vector3.TransformCoordinates(c.p, M), n: Vector3.TransformNormal(c.n, M).normalize() }));
      const W0 = ring.reduce((sum, c) => sum.addInPlace(c.p), new Vector3()).scaleInPlace(1 / ring.length);
      const acr = Vector3.TransformNormal(built.across, M);
      const x0 = acr.subtract(up.scale(Vector3.Dot(acr, up))).normalize();
      const z0 = Vector3.Cross(x0, up);
      let A0 = 0, B0 = 0;
      const rim = ring.map((c) => {
        const d = c.p.subtract(W0);
        const e = { a: Vector3.Dot(d, x0), b: Vector3.Dot(d, z0), h: Vector3.Dot(d, up), na: Vector3.Dot(c.n, x0), nb: Vector3.Dot(c.n, z0), nh: Vector3.Dot(c.n, up), paint: c.paint, shade: c.shade };
        A0 += (2 * e.a * e.a) / ring.length;
        B0 += (2 * e.b * e.b) / ring.length;
        return e;
      });
      // (The oval as big round as the wrist: the same spread either way.)
      A0 = Math.sqrt(A0);
      B0 = Math.sqrt(B0);
      for (const e of rim) {
        // Where it goes round the oval further up the arm.
        const l = Math.hypot(e.a / A0, e.b / B0) || 1;
        e.cos = e.a / A0 / l;
        e.sin = e.b / B0 / l;
      }
      const nr = rim.length;
      const arm = makeArm(this.scene, nr);
      // Coloured as the wrist's edge (its paint and shade), so there's no
      // line; the shade fades to the hand's overall shade a little way up.
      const ac = new Float32Array(ROWS * nr * 4);
      for (let row = 0; row < ROWS; row++) {
        const f = smoothstep(0, 0.12, ROW_T[row]);
        for (let i = 0; i < nr; i++) {
          const { paint, shade: own } = rim[i];
          const sh = lerp(own, shade, f);
          ac.set([paint[0] * sh, paint[1] * sh, paint[2] * sh, 1], (row * nr + i) * 4);
        }
      }
      arm.setVerticesData(VertexBuffer.ColorKind, ac);
      arm.material = this.armMat;
      arm.isPickable = false;
      arm.renderingGroupId = group;
      arm.alwaysSelectAsActiveMesh = true;
      this.sides.push({ hand, arm, elbow, W0, up, x0, rim, A0, B0, pos: new Float32Array(ROWS * nr * 3), nrm: new Float32Array(ROWS * nr * 3) });
    }
    this._wanted = opts;
    this._apply();
    this.update();
  }

  detach() {
    for (const s of this.sides) {
      s.hand.dispose();
      s.arm.dispose();
    }
    this.sides = [];
    this.body = null;
    this._wanted = null;
  }

  setShown(on) {
    this.shown = on;
    this._apply();
  }

  _apply() {
    for (const s of this.sides) {
      s.hand.setEnabled(this.shown);
      s.arm.setEnabled(this.shown);
    }
  }

  // Every frame while shown, after the wheel has turned: each forearm from
  // its wrist to its elbow. `light`: 1 by day, less at night.
  update(light = 1) {
    if (!this.shown || !this.body) return;
    const bodyWorld = this.body.computeWorldMatrix(true);
    for (const s of this.sides) {
      const Mh = s.hand.computeWorldMatrix(true);
      const W = Vector3.TransformCoordinatesToRef(s.W0, Mh, tmp);
      const U = Vector3.TransformNormalToRef(s.up, Mh, tmp2).normalize();
      const X0 = Vector3.TransformNormalToRef(s.x0, Mh, tmp3);
      const E = Vector3.TransformCoordinatesToRef(s.elbow, bodyWorld, tmp4);
      const L = Vector3.Distance(W, E);
      const ex = E.x - W.x, ey = E.y - W.y, ez = E.z - W.z;
      // It leaves the wrist in line with the hand, then bends toward the
      // elbow; only a little when the hand is turned far round (at full
      // lock), as a wrist can only bend so far.
      const lean = 0.04 + 0.26 * smoothstep(0.1, 0.8, (U.x * ex + U.y * ey + U.z * ez) / L);
      const ux = U.x * L * lean, uy = U.y * L * lean, uz = U.z * L * lean;
      const n = s.rim.length;
      for (let row = 0; row < ROWS; row++) {
        const t = ROW_T[row];
        const t2 = t * t, t3 = t2 * t;
        // Along a gentle curve from the wrist to the elbow.
        const h10 = t3 - 2 * t2 + t, h01 = -2 * t3 + 3 * t2, h11 = t3 - t2;
        const cx = W.x + h10 * ux + h01 * ex + h11 * ex;
        const cy = W.y + h10 * uy + h01 * ey + h11 * ey;
        const cz = W.z + h10 * uz + h01 * ez + h11 * ez;
        const d10 = 3 * t2 - 4 * t + 1, d01 = -6 * t2 + 6 * t, d11 = 3 * t2 - 2 * t;
        const D = tmp5.set(d10 * ux + (d01 + d11) * ex, d10 * uy + (d01 + d11) * ey, d10 * uz + (d01 + d11) * ez).normalize();
        const Xr = tmp6.copyFrom(X0).subtractInPlace(D.scale(Vector3.Dot(X0, D))).normalize();
        const Zx = Xr.y * D.z - Xr.z * D.y, Zy = Xr.z * D.x - Xr.x * D.z, Zz = Xr.x * D.y - Xr.y * D.x;
        // Its size here: slim at the wrist, fuller up the arm, a little less
        // at the elbow; and how far it has become an oval.
        const dist = t * L;
        const grow = smoothstep(ARM.swell[0], ARM.swell[1], dist);
        const ease = smoothstep(L - 0.08, L, dist);
        const A = s.A0 + (ARM.wide / 2 - s.A0) * grow - ((ARM.wide - ARM.elbowWide) / 2) * ease;
        const B = s.B0 + (ARM.thick / 2 - s.B0) * grow - ((ARM.thick - ARM.elbowThick) / 2) * ease;
        const oval = smoothstep(0, 0.13, dist);
        for (let i = 0; i < n; i++) {
          const e = s.rim[i];
          const a = lerp(e.a, A * e.cos, oval);
          const b = lerp(e.b, B * e.sin, oval);
          const h = lerp(e.h, 0, oval);
          const k = (row * n + i) * 3;
          s.pos[k] = cx + Xr.x * a + D.x * h + Zx * b;
          s.pos[k + 1] = cy + Xr.y * a + D.y * h + Zy * b;
          s.pos[k + 2] = cz + Xr.z * a + D.z * h + Zz * b;
          // Its surface's direction: the wrist's own, becoming the oval's.
          const ol = Math.hypot(B * e.cos, A * e.sin) || 1;
          const na = lerp(e.na, (B * e.cos) / ol, oval);
          const nb = lerp(e.nb, (A * e.sin) / ol, oval);
          const nh = lerp(e.nh, 0, oval);
          let nx = Xr.x * na + D.x * nh + Zx * nb;
          let ny = Xr.y * na + D.y * nh + Zy * nb;
          let nz = Xr.z * na + D.z * nh + Zz * nb;
          const nl = Math.hypot(nx, ny, nz) || 1;
          s.nrm[k] = nx / nl;
          s.nrm[k + 1] = ny / nl;
          s.nrm[k + 2] = nz / nl;
        }
      }
      s.arm.updateVerticesData(VertexBuffer.PositionKind, s.pos);
      s.arm.updateVerticesData(VertexBuffer.NormalKind, s.nrm);
    }
    const e = Math.round(light * 20) / 20;
    if (e !== this.light) {
      this.light = e;
      this.mat.emissiveColor.set(SKIN[0] * 0.06 * e, SKIN[1] * 0.06 * e, SKIN[2] * 0.06 * e);
      this.armMat.emissiveColor.copyFrom(this.mat.emissiveColor);
    }
  }
}
