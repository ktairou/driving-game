import { Color3, DynamicTexture, Matrix, MeshBuilder, Quaternion, StandardMaterial, Texture, Vector3, VertexBuffer } from "@babylonjs/core";
import { GeometryBuilder } from "./geom.js";
import { coneMesh } from "./world/cones.js";

// What the driving school puts in the world: the yellow box to stop in, with
// a marker bobbing over it, and the sign on your roof.

// `box`: { x, z, yaw (its length runs this way), length, width, y (about) }.
export class StopBox {
  constructor(scene, world) {
    this.scene = scene;
    this.world = world;
    this.box = null;
    this.mesh = null;
  }

  show(box) {
    this.mesh?.dispose();
    this.mesh = null;
    this.marker?.setEnabled(false);
    this.box = box;
    if (!box) return;
    if (!this.mat) {
      const m = new StandardMaterial("lessonMark", this.scene);
      m.disableLighting = true;
      m.emissiveColor = new Color3(1, 0.78, 0.08);
      m.diffuseColor = m.specularColor = Color3.Black();
      m.zOffset = -4;
      m.backFaceCulling = false;
      this.mat = m;
      this.marker = MeshBuilder.CreateCylinder("lessonCone", { diameterTop: 0.9, diameterBottom: 0, height: 1.3, tessellation: 4 }, this.scene);
      this.marker.material = m;
      this.marker.isPickable = false;
    }
    const g = new GeometryBuilder();
    const s = Math.sin(box.yaw);
    const c = Math.cos(box.yaw);
    const hl = box.length / 2;
    const hw = box.width / 2;
    const y0 = this.world.surfaceHeight(box.x, box.z, (box.y ?? 1000) + 2);
    // (It lies on the road, whatever its slope.)
    const P = (a, b) => {
      const x = box.x + c * a + s * b;
      const z = box.z - s * a + c * b;
      return [x, this.world.surfaceHeight(x, z, y0 + 1) + 0.035, z];
    };
    const strip = (a0, a1, b0, b1) => {
      const long = b1 - b0 > a1 - a0;
      const n = Math.max(1, Math.ceil((long ? b1 - b0 : a1 - a0) / 1.2));
      for (let k = 0; k < n; k++) {
        const p = k / n;
        const q = (k + 1) / n;
        const [A0, A1] = long ? [a0, a1] : [a0 + (a1 - a0) * p, a0 + (a1 - a0) * q];
        const [B0, B1] = long ? [b0 + (b1 - b0) * p, b0 + (b1 - b0) * q] : [b0, b1];
        g.addQuad(P(A0, B0), P(A1, B0), P(A1, B1), P(A0, B1), [0, 1, 0], [0, 0], [1, 0], [1, 1], [0, 1]);
      }
    };
    const w = 0.22;
    strip(-hw, hw, -hl, -hl + w);
    strip(-hw, hw, hl - w, hl);
    strip(-hw, -hw + w, -hl + w, hl - w);
    strip(hw - w, hw, -hl + w, hl - w);
    this.mesh = g.toMesh("lessonBox", this.scene);
    this.mesh.material = this.mat;
    this.mesh.isPickable = false;
    this.y = y0;
    this.marker.position.set(box.x, y0 + 3, box.z);
    this.marker.setEnabled(true);
  }

  update(dt, clock) {
    if (!this.mesh) return;
    const k = 0.5 + 0.5 * Math.sin(clock * 4);
    this.mat.alpha = 0.6 + 0.4 * k;
    this.marker.position.y = this.y + 3 + k * 0.5;
    this.marker.rotation.y += dt * 2;
  }

  // Where a car is in it: { along (+ past its middle), across (+ right),
  // turned (radians from straight) }.
  place(v) {
    const { x, z, yaw } = this.box;
    const s = Math.sin(yaw);
    const c = Math.cos(yaw);
    const rx = v.x - x;
    const rz = v.z - z;
    const d = v.heading - yaw;
    return { along: rx * s + rz * c, across: rx * c - rz * s, turned: Math.atan2(Math.sin(d), Math.cos(d)) };
  }
}

// The driving school's sign, on the roof of the car (`car`: its model;
// `groundY`: the road under it). None on an open car. Gives back its mesh.
let signMat = null;
export function roofSign(scene, car, groundY) {
  const body = car?.body;
  if (!body) return null;
  // The top of the roof, over the middle of the car (not an
  // aerial, right in the middle): [height, how far along].
  const inv = body.computeWorldMatrix(true).clone().invert();
  const p = new Vector3();
  let top = null;
  for (const m of car.meshes) {
    // (Nor anything on it, or the sign floats: only what it carries, trims.js.)
    if (/seat|interior|steering|wheel/i.test(m.name) || (m.name === "car_Trims" && !m.metadata?.carry?.own)) continue;
    const pos = m.getVerticesData(VertexBuffer.PositionKind);
    if (!pos) continue;
    const to = m.computeWorldMatrix(true).multiply(inv);
    for (let i = 0; i < pos.length; i += 3) {
      Vector3.TransformCoordinatesFromFloatsToRef(pos[i], pos[i + 1], pos[i + 2], to, p);
      if (Math.abs(p.x) > 0.12 && Math.abs(p.x) < 0.45 && p.z > -1 && p.z < 0.4 && (!top || p.y > top[0])) top = [p.y, p.z];
    }
  }
  if (!top) return null;
  const roof = Vector3.TransformCoordinates(new Vector3(0, top[0], top[1]), body.getWorldMatrix()).y - groundY;
  if (roof < 1.05) return null;
  if (!signMat) {
    const t = new DynamicTexture("lessonSign", { width: 512, height: 160 }, scene, true, Texture.TRILINEAR_SAMPLINGMODE);
    const c = t.getContext();
    c.fillStyle = "#ffffff";
    c.fillRect(0, 0, 512, 160);
    // A red L, and the words.
    c.fillStyle = "#d3121c";
    c.fillRect(34, 22, 26, 116);
    c.fillRect(34, 112, 78, 26);
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.font = "800 52px Segoe UI, Helvetica Neue, Helvetica, Arial, sans-serif";
    c.fillStyle = "#14345f";
    c.fillText("DRIVING", 315, 52);
    c.fillText("SCHOOL", 315, 110);
    t.update();
    signMat = new StandardMaterial("lessonSignMat", scene);
    signMat.diffuseTexture = signMat.emissiveTexture = t;
    signMat.emissiveColor = new Color3(0.35, 0.35, 0.35);
    signMat.specularColor = Color3.Black();
  }
  const g = new GeometryBuilder();
  const w = 0.5; // half its width
  const h = 0.34;
  const face = (n) => {
    const s = n * w; // (the words read the right way from each end)
    g.addQuad([s, 0.04, n * 0.13], [-s, 0.04, n * 0.13], [-s, h, n * 0.08], [s, h, n * 0.08], [0, 0.15, n], [0, 0], [1, 0], [1, 1], [0, 1]);
  };
  face(1);
  face(-1);
  const blank = [0.02, 0.97];
  g.addQuad([-w, h, -0.08], [w, h, -0.08], [w, h, 0.08], [-w, h, 0.08], [0, 1, 0], blank, blank, blank, blank);
  for (const s of [-1, 1]) g.addQuad([s * w, 0.04, -0.13], [s * w, 0.04, 0.13], [s * w, h, 0.08], [s * w, h, -0.08], [s, 0, 0], blank, blank, blank, blank);
  const sign = g.toMesh("lessonRoofSign", scene);
  sign.material = signMat;
  sign.isPickable = false;
  sign.parent = body;
  sign.position.set(0, top[0], top[1]);
  return sign;
}

// Traffic cones put out for a lesson (`spots`: [{ x, z, yaw }]): drive into
// one and it's knocked over. `gone`: put away.
export class LessonCones {
  constructor(scene, world, spots) {
    this.mesh = coneMesh(scene, "lessonCones");
    this.mesh.material = scene.materials.find((m) => m.name === "coneMat");
    this.mesh.isPickable = false;
    this.mesh.alwaysSelectAsActiveMesh = true;
    this.list = spots.map((p) => ({ x: p.x, z: p.z, y: world.surfaceHeight(p.x, p.z), yaw: p.yaw, tilt: 0, vx: 0, vz: 0, hit: false, gone: false }));
    this.matrices = new Float32Array(spots.length * 16);
    this.mesh.thinInstanceSetBuffer("matrix", this.matrices, 16, false);
    this._draw();
  }

  _draw() {
    this.list.forEach((c, i) => {
      const s = c.gone ? 0 : 1.15;
      Matrix.Compose(new Vector3(s, s, s), Quaternion.RotationYawPitchRoll(c.yaw, c.tilt, 0), new Vector3(c.x, c.y + (c.hit ? 0.16 : 0), c.z)).copyToArray(this.matrices, i * 16);
    });
    this.mesh.thinInstanceBufferUpdated("matrix");
  }

  // Moves them on; gives back how many were knocked over just now.
  update(dt, v) {
    let hits = 0;
    const s = Math.sin(v.heading);
    const c = Math.cos(v.heading);
    for (const k of this.list) {
      if (k.gone) continue;
      if (k.hit) {
        k.tilt += (1.5 - k.tilt) * Math.min(1, dt * 9);
        k.x += k.vx * dt;
        k.z += k.vz * dt;
        k.vx -= k.vx * Math.min(1, dt * 2.5);
        k.vz -= k.vz * Math.min(1, dt * 2.5);
        continue;
      }
      const rx = k.x - v.x;
      const rz = k.z - v.z;
      if (Math.abs(rx * s + rz * c) > v.length / 2 + 0.12 || Math.abs(rx * c - rz * s) > 1.05) continue;
      Object.assign(k, { hit: true, yaw: v.heading, vx: v.vx * 1.2, vz: v.vz * 1.2 });
      hits++;
    }
    this._draw();
    return hits;
  }

  dispose() {
    this.mesh.dispose();
  }
}
