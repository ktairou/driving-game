import { Color3, DynamicTexture, Mesh, MeshBuilder, PBRMaterial, StandardMaterial, TransformNode, Vector3, VertexBuffer } from "@babylonjs/core";

// The Christmas elf himself (elf.js says where he is and elfDays.js what he's
// been up to): a little figure made of simple shapes, with arms, legs and a
// head that move. He wears a green tunic with a jagged gold collar and hem,
// candy-striped leggings, plum shoes that curl at the toe, and a long floppy
// plum hat with a bell on the end.

// A colour from "#rrggbb", made linear (as vertex colours are).
export function linear(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => (v / 255) ** 2.2);
}

// Gathers coloured shapes and merges them into one mesh. Every position is the
// shape's middle.
export class Parts {
  constructor(scene) {
    this.scene = scene;
    this.list = [];
  }
  add(m, hex) {
    const c = linear(hex);
    const n = m.getTotalVertices();
    const a = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) a.set([c[0], c[1], c[2], 1], i * 4);
    m.setVerticesData(VertexBuffer.ColorKind, a);
    this.list.push(m);
    return m;
  }
  box(hex, x, y, z, sx, sy, sz) {
    const m = MeshBuilder.CreateBox("elfPart", { width: sx, height: sy, depth: sz }, this.scene);
    m.position.set(x, y, z);
    return this.add(m, hex);
  }
  ball(hex, x, y, z, dx, dy = dx, dz = dx, segments = 8) {
    const m = MeshBuilder.CreateSphere("elfPart", { diameterX: dx, diameterY: dy, diameterZ: dz, segments }, this.scene);
    m.position.set(x, y, z);
    return this.add(m, hex);
  }
  cyl(hex, x, y, z, bottom, top, h, tessellation = 14) {
    const m = MeshBuilder.CreateCylinder("elfPart", { diameterBottom: bottom, diameterTop: top, height: h, tessellation }, this.scene);
    m.position.set(x, y, z);
    return this.add(m, hex);
  }
  // A round rope through points [x, y, z]; `r`: how thick, or how thick at each share of the way.
  tube(hex, points, r, tessellation = 8) {
    const path = points.map((p) => new Vector3(...p));
    const fn = typeof r === "function" ? (i) => r(i / (path.length - 1)) : undefined;
    const m = MeshBuilder.CreateTube("elfPart", { path, radius: fn ? undefined : r, radiusFunction: fn, tessellation, cap: Mesh.CAP_ALL }, this.scene);
    return this.add(m, hex);
  }
  // A flat strip through points, `wide` metres wide along `across` (a direction); seen from both sides.
  strip(hex, points, wide, across) {
    const a = new Vector3(...across).normalize().scale(wide / 2);
    const path = points.map((p) => new Vector3(...p));
    const m = MeshBuilder.CreateRibbon("elfPart", { pathArray: [path.map((p) => p.add(a)), path.map((p) => p.subtract(a))], sideOrientation: Mesh.DOUBLESIDE }, this.scene);
    return this.add(m, hex);
  }
  // A shape turned on a lathe: profile [[radius, height], ...].
  lathe(hex, x, y, z, profile, tessellation = 18) {
    const m = MeshBuilder.CreateLathe("elfPart", { shape: profile.map(([r, h]) => new Vector3(r, h, 0)), tessellation, sideOrientation: Mesh.DOUBLESIDE }, this.scene);
    m.position.set(x, y, z);
    return this.add(m, hex);
  }
  ring(hex, x, y, z, diameter, thickness, tessellation = 18) {
    const m = MeshBuilder.CreateTorus("elfPart", { diameter, thickness, tessellation }, this.scene);
    m.position.set(x, y, z);
    return this.add(m, hex);
  }
  merge(name, material, parent = null) {
    const m = Mesh.MergeMeshes(this.list, true, true);
    this.list = [];
    m.name = name;
    m.material = material;
    m.isPickable = false;
    m.parent = parent;
    return m;
  }
}

// The finishes one day's things are made of.
export function elfMaterials(scene) {
  const pbr = (name, roughness, metallic = 0) => {
    const m = new PBRMaterial(`elf_${name}`, scene);
    m.albedoColor = Color3.White();
    m.roughness = roughness;
    m.metallic = metallic;
    m.maxSimultaneousLights = 6;
    return m;
  };
  const M = { matte: pbr("matte", 0.85), satin: pbr("satin", 0.45), shiny: pbr("shiny", 0.18) };
  // (Shines by itself: a nose, a sparkle.)
  M.glow = new StandardMaterial("elf_glow", scene);
  M.glow.disableLighting = true;
  M.glow.emissiveColor = Color3.White();
  M.glow.specularColor = Color3.Black();
  return M;
}

const C = {
  skin: "#f2c19c",
  blush: "#ee8f7f",
  tunic: "#1f9a4d",
  tunicDark: "#15713a",
  gold: "#f6b92c",
  plum: "#7a2f9d",
  plumDark: "#5d2279",
  red: "#e0332f",
  white: "#fbf7ef",
  ginger: "#d9692a",
  dark: "#2a1a14",
  eye: "#2f8f55",
  mouth: "#7a1f24",
};

// Where he's looking is +z; his feet are at the origin. About 0.8 m to the top
// of his head. Returns the nodes to move.
export function buildElf(scene, M, scale = 1.15) {
  const root = new TransformNode("elf", scene); // where he stands
  const bob = new TransformNode("elfBob", scene); // jumps, and tips over when he lies down
  bob.parent = root;
  bob.scaling.setAll(scale);

  // Body: the tunic, its belt and gold zigzags.
  const p = new Parts(scene);
  p.lathe(C.tunic, 0, 0, 0, [[0.0, 0.25], [0.15, 0.25], [0.125, 0.31], [0.098, 0.37], [0.112, 0.43], [0.1, 0.49], [0.05, 0.535], [0, 0.54]]);
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * Math.PI * 2;
    const hem = p.cyl(C.gold, Math.sin(a) * 0.137, 0.235, Math.cos(a) * 0.137, 0, 0.095, 0.075, 4);
    hem.rotation.y = a;
    const col = p.cyl(C.gold, Math.sin(a) * 0.088, 0.494, Math.cos(a) * 0.088, 0, 0.075, 0.075, 4);
    col.rotation.set(-0.5, a, 0);
  }
  p.cyl(C.dark, 0, 0.365, 0, 0.215, 0.208, 0.04, 18);
  p.box(C.gold, 0, 0.365, 0.104, 0.055, 0.05, 0.014);
  for (const y of [0.42, 0.46]) p.ball(C.gold, 0, y, 0.11, 0.024);
  p.cyl(C.skin, 0, 0.535, 0, 0.075, 0.07, 0.05, 10);
  const body = p.merge("elfBody", M.matte, bob);

  // Head, hat and face.
  const head = new TransformNode("elfHead", scene);
  head.parent = bob;
  head.position.y = 0.54;
  p.ball(C.skin, 0, 0.135, 0, 0.25, 0.245, 0.235, 14);
  for (const s of [-1, 1]) {
    // Long ears, sticking out and up.
    const ear = p.cyl(C.skin, s * 0.16, 0.16, -0.005, 0.075, 0, 0.16, 10);
    ear.scaling.z = 0.5;
    ear.rotation.z = -s * 1.15;
    const inner = p.cyl(C.blush, s * 0.152, 0.155, 0.014, 0.04, 0, 0.1, 8);
    inner.scaling.z = 0.4;
    inner.rotation.z = -s * 1.15;
    p.ball("#ffffff", s * 0.047, 0.15, 0.1, 0.066, 0.075, 0.04, 10);
    p.ball(C.eye, s * 0.044, 0.148, 0.114, 0.038, 0.042, 0.026);
    p.ball("#101010", s * 0.043, 0.148, 0.124, 0.02, 0.023, 0.014);
    p.ball("#ffffff", s * 0.038 + 0.006, 0.157, 0.13, 0.008, 0.008, 0.006, 4);
    const brow = p.box(C.ginger, s * 0.05, 0.202, 0.1, 0.062, 0.014, 0.02);
    brow.rotation.z = s * 0.28;
    p.ball(C.blush, s * 0.08, 0.098, 0.083, 0.05, 0.042, 0.03);
    for (const [dx, dy] of [[0, 0], [0.018, 0.008], [0.006, 0.018]]) p.ball(C.ginger, s * (0.066 + dx), 0.118 + dy, 0.098 - dx * 0.5, 0.008, 0.008, 0.008, 3);
    // Ginger tufts under the hat's brim.
    p.ball(C.ginger, s * 0.095, 0.205, 0.03, 0.08, 0.06, 0.09);
  }
  p.ball(C.ginger, 0.02, 0.228, 0.085, 0.1, 0.045, 0.06);
  p.ball(C.skin, 0, 0.122, 0.128, 0.042, 0.038, 0.042);
  // A wide cheeky grin, one tooth missing.
  p.ball(C.mouth, 0, 0.07, 0.094, 0.11, 0.05, 0.04, 10);
  for (const x of [-0.028, -0.01, 0.028]) p.box("#ffffff", x, 0.083, 0.108, 0.016, 0.016, 0.014);
  p.tube(C.skin, [[-0.058, 0.093, 0.094], [-0.03, 0.09, 0.114], [0, 0.0885, 0.119], [0.03, 0.09, 0.114], [0.058, 0.093, 0.094]], 0.006, 6);
  // The hat: a gold band, a long cone that flops over, a bell.
  const band = p.cyl(C.gold, 0, 0.222, -0.012, 0.246, 0.236, 0.045, 20);
  band.rotation.x = -0.1;
  p.tube(
    C.plum,
    [[0, 0.22, -0.014], [0, 0.28, -0.024], [0.008, 0.345, -0.045], [0.04, 0.4, -0.075], [0.095, 0.425, -0.1], [0.15, 0.405, -0.115], [0.185, 0.35, -0.12]],
    (t) => 0.114 * (1 - t) ** 0.85 + 0.01,
    14,
  );
  p.ball(C.gold, 0.19, 0.325, -0.12, 0.05);
  const face = p.merge("elfHeadMesh", M.matte, head);
  // Eyelids, for blinking and sleeping.
  for (const s of [-1, 1]) {
    p.ball(C.skin, s * 0.047, 0.15, 0.1, 0.076, 0.084, 0.062, 10);
    p.tube(C.dark, [[s * 0.016, 0.142, 0.126], [s * 0.044, 0.134, 0.133], [s * 0.074, 0.142, 0.122]], 0.004, 5);
  }
  const lids = p.merge("elfLids", M.matte, head);
  lids.setEnabled(false);

  // Arms hang from the shoulders, legs from the hips (both straight down).
  const limb = (x, y) => {
    const n = new TransformNode("elfLimb", scene);
    n.parent = bob;
    n.position.set(x, y, 0);
    return n;
  };
  const meshes = [body, face, lids];
  const arms = [-1, 1].map((s) => {
    const n = limb(s * 0.098, 0.485);
    p.tube(C.tunic, [[0, 0.01, 0], [0, -0.09, 0], [0, -0.175, 0]], (t) => 0.034 + t * 0.008, 10);
    p.cyl(C.gold, 0, -0.178, 0, 0.1, 0.092, 0.03, 12);
    p.ball(C.skin, 0, -0.222, 0, 0.066, 0.078, 0.058);
    p.ball(C.skin, -s * 0.03, -0.212, 0.018, 0.026, 0.04, 0.026, 5);
    meshes.push(p.merge("elfArm", M.matte, n));
    return n;
  });
  const legs = [-1, 1].map((s) => {
    const n = limb(s * 0.058, 0.28);
    for (let k = 0; k < 6; k++) p.cyl(k % 2 ? C.red : C.white, 0, -0.02 - k * 0.036, 0, 0.076, 0.078, 0.0365, 12);
    p.ball(C.plum, 0, -0.243, 0.025, 0.094, 0.075, 0.17);
    p.tube(C.plum, [[0, -0.255, 0.08], [0, -0.25, 0.125], [0, -0.225, 0.152], [0, -0.197, 0.146], [0, -0.187, 0.125]], (t) => 0.03 * (1 - t) + 0.008, 8);
    p.ball(C.gold, 0, -0.18, 0.112, 0.032, 0.032, 0.032, 6);
    p.cyl(C.gold, 0, -0.218, 0, 0.088, 0.094, 0.022, 12);
    meshes.push(p.merge("elfLeg", M.matte, n));
    return n;
  });
  return new ElfFigure({ root, bob, head, arms, legs, lids, meshes });
}

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

class ElfFigure {
  constructor(nodes) {
    Object.assign(this, nodes);
    this.pose = "stand";
    this.happy = 0; // seconds of jumping and waving left
    this.t = Math.random() * 10;
    this.faceYaw = 0; // which way he faces
    this.turn = 0; // how far he's turned round to look at you
  }

  // Each frame. `to`: where you are, [x, z], if you're near enough to look at.
  update(dt, to) {
    this.t += dt;
    const t = this.t;
    const [aL, aR] = this.arms;
    const [lL, lR] = this.legs;
    const happy = this.happy > 0;
    this.happy = Math.max(0, this.happy - dt);
    // (Straight down, then each pose moves what it needs.)
    const set = (n, x, y, z) => n.rotation.set(x, y, z);
    set(aL, 0, 0, -0.18);
    set(aR, 0, 0, 0.18);
    set(lL, 0, 0, 0);
    set(lR, 0, 0, 0);
    this.bob.position.set(0, 0, 0);
    set(this.bob, 0, 0, 0);
    set(this.head, Math.sin(t * 1.1) * 0.05, 0, Math.sin(t * 0.8) * 0.09);
    const breathe = Math.sin(t * 2.2) * 0.04;
    let asleep = false;

    const pose = this.pose;
    const lying = pose === "angel" || pose === "sleep";
    if (pose === "sit") {
      set(lL, -1.45, 0, -0.16);
      set(lR, -1.45, 0, 0.16);
      this.bob.position.y = -0.2 * this.bob.scaling.y;
      set(aL, -0.5, 0, -0.35);
      set(aR, -0.5, 0, 0.35);
      lL.rotation.x += Math.sin(t * 3) * 0.12;
      lR.rotation.x -= Math.sin(t * 3) * 0.12;
    } else if (pose === "hang") {
      // Both hands up, holding on, legs swinging.
      set(aL, 0, 0, -2.9);
      set(aR, 0, 0, 2.9);
      set(lL, Math.sin(t * 3.2) * 0.45, 0, -0.1);
      set(lR, -Math.sin(t * 3.2) * 0.45, 0, 0.1);
    } else if (pose === "lift") {
      // Up and down with the weights (elfDays.js moves the bar with `lift`).
      this.lift = 0.5 + 0.5 * Math.sin(t * 1.9);
      const up = 1.35 + this.lift * 1.45;
      set(aL, -0.25, 0, -up);
      set(aR, -0.25, 0, up);
      set(lL, 0, 0, -0.14);
      set(lR, 0, 0, 0.14);
      this.bob.position.y = -0.03 * (1 - this.lift);
    } else if (pose === "point") {
      // One hand out in front (drawing, sticking, pulling a ribbon).
      set(aR, -1.6 + Math.sin(t * 6) * 0.22, 0, 0.1 + Math.cos(t * 6) * 0.2);
      set(aL, 0, 0, -0.5 - breathe);
    } else if (pose === "angel") {
      const k = Math.sin(t * 2.6);
      set(aL, 0, 0, -1.6 - k * 0.75);
      set(aR, 0, 0, 1.6 + k * 0.75);
      set(lL, 0, 0, -0.3 + k * 0.22);
      set(lR, 0, 0, 0.3 - k * 0.22);
    } else if (pose === "sleep") {
      asleep = !happy;
      set(aL, -0.25, 0, -0.3);
      set(aR, -0.25, 0, 0.3);
      set(this.head, 0, 0, 0.25);
    } else {
      // Standing: hands on hips one moment, giggling behind a hand the next.
      const giggle = Math.sin(t * 0.7) > 0.3;
      set(aL, 0, 0, -0.45 - breathe);
      if (giggle) {
        set(aR, -2.05, 0, -0.42);
        this.bob.position.y = Math.abs(Math.sin(t * 9)) * 0.012;
        this.head.rotation.x += 0.1 + Math.sin(t * 18) * 0.03;
      } else set(aR, 0, 0, 0.45 + breathe);
    }

    if (happy) {
      // Found! Up he jumps, waving both hands and laughing.
      const hop = Math.abs(Math.sin(t * 6.5));
      {
        this.bob.position.y = hop * (pose === "hang" ? 0.06 : 0.2) + (pose === "sit" ? this.bob.position.y * 0.4 : 0);
        set(lL, -hop * 0.35, 0, -0.1 - hop * 0.25);
        set(lR, -hop * 0.35, 0, 0.1 + hop * 0.25);
      }
      set(aL, 0, 0, -2.5 + Math.sin(t * 13) * 0.45);
      set(aR, 0, 0, 2.5 + Math.sin(t * 13 + 1) * 0.45);
      set(this.head, -0.1 + Math.sin(t * 20) * 0.05, 0, Math.sin(t * 7) * 0.16);
    }
    const flat = lying && !happy;
    if (flat) this.bob.rotation.x = -Math.PI / 2;

    // He turns his head to watch you, and all the way round once you've found him.
    let look = 0;
    if (to && !flat) {
      const m = this.root.getAbsolutePosition();
      look = wrap(Math.atan2(to[0] - m.x, to[1] - m.z) - this.faceYaw);
    }
    const body = happy ? look : 0;
    this.turn += wrap(body - this.turn) * Math.min(1, dt * 5);
    this.root.rotation.y = this.faceYaw + this.turn;
    if (!flat) this.head.rotation.y = Math.max(-1.1, Math.min(1.1, wrap(look - this.turn))) * (asleep ? 0 : 1);
    this.lids.setEnabled(asleep || t % 3.4 < 0.13);
  }

  dispose() {
    this.root.dispose(false, false);
  }
}

// A little drawn picture on a see-through or plain sheet: `draw(ctx, w, h)`.
export function picture(scene, name, w, h, draw, alpha = false) {
  const t = new DynamicTexture(name, { width: w, height: h }, scene, true);
  const g = t.getContext();
  if (alpha) g.clearRect(0, 0, w, h);
  draw(g, w, h);
  t.hasAlpha = alpha;
  t.update(true);
  return t;
}

// The elf's face as a picture (the cards on screen, the TVs on the 18th):
// about `r` across from (x, y), pulling face number `k`.
export function drawElfFace(g, x, y, r, k = 0, t = 0) {
  g.save();
  g.translate(x, y);
  g.scale(r / 100, r / 100);
  const oval = (cx, cy, rx, ry, col, rot = 0) => {
    g.fillStyle = col;
    g.beginPath();
    g.ellipse(cx, cy, rx, ry, rot, 0, Math.PI * 2);
    g.fill();
  };
  // Ears
  for (const s of [-1, 1]) {
    g.fillStyle = C.skin;
    g.beginPath();
    g.moveTo(s * 58, -8);
    g.quadraticCurveTo(s * 110, -46, s * 128, -50);
    g.quadraticCurveTo(s * 108, 14, s * 56, 26);
    g.fill();
    g.fillStyle = C.blush;
    g.beginPath();
    g.moveTo(s * 66, 0);
    g.quadraticCurveTo(s * 98, -28, s * 112, -36);
    g.quadraticCurveTo(s * 96, 8, s * 64, 16);
    g.fill();
  }
  oval(0, 12, 72, 70, C.skin);
  for (const s of [-1, 1]) oval(s * 58, -28, 18, 14, C.ginger);
  oval(10, -42, 30, 13, C.ginger);
  // Hat
  g.fillStyle = C.plum;
  g.beginPath();
  g.moveTo(-70, -44);
  g.quadraticCurveTo(-40, -130, 40, -128);
  g.quadraticCurveTo(104, -124, 112, -66);
  g.quadraticCurveTo(84, -98, 56, -86);
  g.quadraticCurveTo(66, -66, 70, -44);
  g.closePath();
  g.fill();
  g.fillStyle = C.gold;
  g.beginPath();
  g.roundRect(-76, -56, 152, 24, 12);
  g.fill();
  oval(113, -56, 13, 13, C.gold);
  // Eyes, brows, cheeks, nose
  const wink = k === 2;
  for (const s of [-1, 1]) {
    if (wink && s === 1) {
      g.strokeStyle = C.dark;
      g.lineWidth = 6;
      g.beginPath();
      g.arc(27, 2, 16, Math.PI * 1.1, Math.PI * 1.9);
      g.stroke();
    } else {
      oval(s * 27, 0, 19, 22, "#ffffff");
      const cross = k === 1 ? -s * 9 : Math.sin(t * 1.7) * 6;
      oval(s * 27 + cross, 2, 11, 12, C.eye);
      oval(s * 27 + cross, 2, 6, 7, "#101010");
      oval(s * 27 + cross + 3, -3, 2.5, 2.5, "#ffffff");
    }
    g.strokeStyle = C.ginger;
    g.lineWidth = 7;
    g.lineCap = "round";
    g.beginPath();
    g.moveTo(s * 12, -27 + (k === 3 ? -6 : 4));
    g.lineTo(s * 44, -32 + (k === 3 ? -4 : 0));
    g.stroke();
    oval(s * 46, 30, 14, 10, C.blush);
  }
  oval(0, 20, 12, 11, "#e8ab85");
  // Mouth
  g.fillStyle = C.mouth;
  g.beginPath();
  if (k === 3) g.ellipse(0, 54, 18, 20, 0, 0, Math.PI * 2);
  else {
    g.moveTo(-38, 40);
    g.quadraticCurveTo(0, 48, 38, 40);
    g.quadraticCurveTo(30, 74, 0, 74);
    g.quadraticCurveTo(-30, 74, -38, 40);
  }
  g.fill();
  if (k === 1) {
    oval(6, 70 + Math.sin(t * 8) * 4, 15, 22, "#f0707c");
  } else if (k !== 3) {
    g.fillStyle = "#ffffff";
    g.fillRect(-22, 43, 13, 11);
    g.fillRect(-7, 45, 13, 11);
    g.fillRect(16, 43, 11, 10);
  }
  g.restore();
}
