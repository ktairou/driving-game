import { Color3, Matrix, Mesh, MeshBuilder, PBRMaterial, Quaternion, Vector3, VertexData } from "@babylonjs/core";

// The driver's hands on the steering wheel, seen from the driver's seat: each
// hand grips the rim at quarter to three and turns with it, and a bare
// forearm runs from the wrist down out of view. cabin.js shows them with the
// cockpit.
//
// The hand is Meta's "generic-hand" from the WebXR Input Profiles (MIT,
// public/assets/hands/LICENSE.md): a skinned right hand whose 25 joints are
// all children of one root, each placed in the hand's own space. Here each
// finger is bent at its three joints just enough to wrap a rim of the wheel's
// thickness, the skin is worked out once on the CPU and the result kept as a
// plain mesh (so it costs no more to draw than any other small mesh). The
// left hand is the same hand mirrored.

const URL = "assets/hands/right.glb";
const SKIN = [0.5, 0.28, 0.175]; // linear
const FINGER_R = 0.0095; // about half a finger's thickness
const DEG = Math.PI / 180;
const tmp = new Vector3();
const tmp2 = new Vector3();
const tmp3 = new Vector3();
const tmp4 = new Vector3();

// Tuning, for the test pictures (window.__handTune overrides these).
const TUNE = { thumbIn: 0.6, back: 40, knuckle: 0.3, thumb: [0.15, 0.35, 0.3], scale: 0.95, shift: [0, 0, 0], grip: 30, tilt: 40, cavity: 2.5, inside: 0.45 };

// The model's wrist runs up +y (in its own space) and flares open at the end:
// that end (above CUT) is trimmed off, and the forearm starts inside the
// wrist at BAND, sized to fit it there.
const CUT = 0.07;
const BAND = [0.06, 0.068];
const CUFF = { wide: 0.05, thick: 0.03 }; // (worked out from the model when it loads)
// The forearm's size at the elbow end.
const ELBOW = { wide: 0.086, thick: 0.068 };

// ---- The model file ------------------------------------------------------------

let loading = null;
function loadHand() {
  loading ??= fetch(URL)
    .then((r) => {
      if (!r.ok) throw new Error(`${URL}: ${r.status}`);
      return r.arrayBuffer();
    })
    .then(parseGlb);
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
    jnt: read(prim.attributes.JOINTS_0),
    wgt: read(prim.attributes.WEIGHTS_0),
    idx: trim(read(prim.indices), read(prim.attributes.POSITION)),
    joints,
    invBind: joints.map((_, k) => Matrix.FromArray(ibm, k * 16)),
  };
}

// The triangles that are not part of the flared end of the wrist.
function trim(idx, pos) {
  const keep = [];
  for (let t = 0; t < idx.length; t += 3) {
    if ([idx[t], idx[t + 1], idx[t + 2]].some((i) => pos[i * 3 + 1] > CUT)) continue;
    keep.push(idx[t], idx[t + 1], idx[t + 2]);
  }
  return Uint32Array.from(keep);
}

// ---- Posing ----------------------------------------------------------------------

// The hand gripping a rim of tube radius `rt`, in a frame where the rim's tube
// runs along +z through the origin, +x points away from the wheel's middle
// and +y toward the driver (as cabin.js gives it). Returns the mesh and its
// wrist point.
function buildHand(scene, data, rt) {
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
  // The thumb: across the rim's face toward the wheel's middle, a little bent.
  curl(["thumb-metacarpal", "thumb-phalanx-proximal", "thumb-phalanx-distal", "thumb-tip"], [...tune.thumb, 0], bendAxis, Quaternion.RotationAxis(palm, tune.thumbIn));
  const centre = centres.reduce((s, c) => s.addInPlace(c), new Vector3()).scaleInPlace(1 / centres.length);

  // The wrist where the forearm goes in: the middle and size of the skin
  // in a thin slice across it.
  const cuffAt = new Vector3();
  let na = 0, aMin = 1, aMax = -1, pMin = 1, pMax = -1;
  for (let i = 0; i < data.pos.length; i += 3) {
    const y = data.pos[i + 1];
    if (y < BAND[0] || y > BAND[1]) continue;
    const p = Vector3.FromArray(data.pos, i);
    cuffAt.addInPlace(p);
    na++;
    const a = Vector3.Dot(p, across), b = Vector3.Dot(p, palm);
    aMin = Math.min(aMin, a); aMax = Math.max(aMax, a); pMin = Math.min(pMin, b); pMax = Math.max(pMax, b);
  }
  cuffAt.scaleInPlace(1 / Math.max(1, na));
  CUFF.wide = (aMax - aMin) * 0.94 * tune.scale;
  CUFF.thick = (pMax - pMin) * 0.94 * tune.scale;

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
  vd.applyToMesh(hand);
  // Where the forearm joins: the open end of the wrist, and which way is across it.
  // (The cuff moves with the wrist joint, which the pose leaves where it was.)
  const wrist = place(cuffAt, new Vector3(), false);
  const acrossOut = place(across, new Vector3(), true);
  return { hand, wrist, across: acrossOut, det, shade };
}

// The forearm: an oval tube from y = 0 (the wrist, flattened like it) to
// y = 1 (the elbow), across along x. Stretched to length every frame.
function makeArm(scene) {
  const arm = MeshBuilder.CreateCylinder("handArm", { height: 1, diameter: 1, tessellation: 20, subdivisions: 8, cap: Mesh.NO_CAP }, scene);
  arm.bakeTransformIntoVertices(Matrix.Translation(0, 0.5, 0));
  const p = arm.getVerticesData("position");
  for (let i = 0; i < p.length; i += 3) {
    const t = Math.min(1, Math.max(0, p[i + 1]));
    const k = Math.sqrt(t); // widens quickly above the wrist, then evenly
    p[i] *= CUFF.wide + (ELBOW.wide - CUFF.wide) * k;
    p[i + 2] *= CUFF.thick + (ELBOW.thick - CUFF.thick) * k;
  }
  arm.setVerticesData("position", p);
  const nr = [];
  VertexData.ComputeNormals(p, arm.getIndices(), nr);
  arm.setVerticesData("normal", nr);
  return arm;
}

export class Hands {
  constructor(scene) {
    this.scene = scene;
    const m = new PBRMaterial("handSkin", scene);
    m.albedoColor = new Color3(...SKIN);
    m.metallic = 0;
    m.roughness = 0.5;
    // (A little of their own light: under the roof they'd be in deep shade.)
    m.emissiveColor = new Color3(...SKIN).scale(0.06);
    this.mat = m;
    this.sides = [];
    this.shown = false;
    this.body = null;
    this.data = null;
    this._wanted = null;
    loadHand()
      .then((d) => {
        this.data = d;
        if (this._wanted) this.attach(this._wanted);
      })
      .catch((err) => console.warn("Hands did not load", err));
  }

  // Hold the wheel. `node`: what spins with it. In its space: `centre` of the
  // rim, `axis` (toward the driver), `top` (12 o'clock), `R` (to the middle of
  // the rim's tube) and `rt` (the tube's radius). `body`: the vehicle's body,
  // `eye` the driver's eye in it; `group`: rendering group (1 with the kit).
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
    for (const s of [1, -1]) {
      // Ten to two: `grip` degrees up from quarter to three. The tangent runs
      // up the rim toward 12 on both sides (so the index finger is on top).
      const out = r.scale(s * Math.cos(g)).add(u.scale(Math.sin(g)));
      const tan = u.scale(Math.cos(g)).subtract(r.scale(s * Math.sin(g)));
      const { hand, wrist, across, det, shade } = buildHand(this.scene, this.data, rt);
      this.det = det;
      // Into the wheel's space: x out from the middle, y toward the driver,
      // z up the rim. (Mirrored for the other hand: a left hand, not a copy.)
      const at = centre.add(out.scale(R));
      const M = Matrix.FromValues(out.x, out.y, out.z, 0, a.x, a.y, a.z, 0, tan.x, tan.y, tan.z, 0, at.x, at.y, at.z, 1);
      hand.bakeTransformIntoVertices(M);
      const wristLocal = Vector3.TransformCoordinates(wrist, M);
      const acrossLocal = Vector3.TransformNormal(across, M).normalize();
      hand.parent = node;
      hand.material = this.mat;
      hand.isPickable = false;
      hand.renderingGroupId = group;
      hand.alwaysSelectAsActiveMesh = true;
      // Which side it's on, from where the grip is in the body (+x is the car's right).
      const xBody = Vector3.TransformCoordinates(Vector3.TransformCoordinates(at, nodeWorld), invBody).x;
      // The elbow: low beside the seat, out of view.
      const elbow = new Vector3(eye.x + Math.sign(xBody || s) * 0.24, eye.y - 0.55, eye.z - 0.08);
      const arm = makeArm(this.scene);
      // (The same overall shade as the hand, so there's no line at the wrist.)
      const nv = arm.getTotalVertices();
      const ac = new Float32Array(nv * 4);
      for (let i = 0; i < nv; i++) ac.set([shade, shade * (0.97 + 0.03 * shade), shade * (0.95 + 0.05 * shade), 1], i * 4);
      arm.setVerticesData("color", ac);
      arm.material = this.mat;
      arm.isPickable = false;
      arm.renderingGroupId = group;
      arm.alwaysSelectAsActiveMesh = true;
      arm.rotationQuaternion = new Quaternion();
      this.sides.push({ hand, arm, wristLocal, acrossLocal, elbow });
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
      const wrist = Vector3.TransformCoordinatesToRef(s.wristLocal, s.hand.computeWorldMatrix(true), tmp);
      const elbow = Vector3.TransformCoordinatesToRef(s.elbow, bodyWorld, tmp2);
      s.arm.position.copyFrom(wrist);
      const d = elbow.subtract(wrist);
      const len = d.length();
      s.arm.scaling.set(1, len, 1);
      // Turned so its flat sides line up with the back of the hand.
      d.scaleInPlace(1 / len);
      const x = Vector3.TransformNormalToRef(s.acrossLocal, s.hand.getWorldMatrix(), tmp3);
      x.subtractInPlace(d.scale(Vector3.Dot(x, d))).normalize();
      const z = Vector3.CrossToRef(x, d, tmp4);
      Quaternion.RotationQuaternionFromAxisToRef(x, d, z, s.arm.rotationQuaternion);
    }
    const e = Math.round(light * 20) / 20;
    if (e !== this.light) {
      this.light = e;
      this.mat.emissiveColor.set(SKIN[0] * 0.06 * e, SKIN[1] * 0.06 * e, SKIN[2] * 0.06 * e);
    }
  }
}
