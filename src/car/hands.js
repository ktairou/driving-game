import { Color3, Matrix, Mesh, MeshBuilder, PBRMaterial, Quaternion, Vector3 } from "@babylonjs/core";

// The driver's hands on the steering wheel, seen from the driver's seat: each
// hand grips the rim at quarter to three and turns with it, and a bare
// forearm runs from the wrist down out of view. Built from simple shapes (no
// model to download). cabin.js shows them with the cockpit.

const SKIN = [0.6, 0.35, 0.23]; // linear
const FINGER_R = 0.0092;
const tmp = new Vector3();
const tmp2 = new Vector3();
const UP = new Vector3(0, 1, 0);

// One hand round a rim of tube radius `rt`, in a frame where the rim's tube
// runs along +z through the origin, +x points away from the wheel's middle
// and +y toward the driver. Returns the merged mesh and its wrist point.
function buildHand(scene, rt) {
  const parts = [];
  const around = (theta, r, z) => new Vector3(Math.cos(theta) * r, Math.sin(theta) * r, z);
  const DEG = Math.PI / 180;
  // The back of the hand, over the outside of the rim, toward the driver.
  const body = MeshBuilder.CreateSphere("handBody", { diameterX: 0.04, diameterY: 0.095, diameterZ: 0.088, segments: 8 }, scene);
  body.rotation.z = -32 * DEG;
  body.position.copyFrom(around(40 * DEG, rt + 0.03, -0.004));
  parts.push(body);
  // Four fingers curled round the rim, from the outside, behind it and back
  // round the inside; the little finger lowest and shortest.
  const fingers = [
    { z: 0.03, to: -158, r: 0.0092 },
    { z: 0.0105, to: -165, r: 0.0098 },
    { z: -0.009, to: -162, r: 0.0095 },
    { z: -0.0275, to: -148, r: 0.0086 },
  ];
  for (const f of fingers) {
    const path = [];
    for (let a = 25; a >= f.to; a -= 15) path.push(around(a * DEG, rt + f.r + 0.0015, f.z));
    parts.push(MeshBuilder.CreateTube("handFinger", { path, radius: f.r, tessellation: 7, cap: Mesh.CAP_ALL }, scene));
  }
  // The thumb, along the driver's side of the rim, toward the middle.
  const thumb = [];
  for (let k = 0; k <= 6; k++) {
    const t = k / 6;
    thumb.push(around((70 + 60 * t) * DEG, rt + 0.012, 0.047 - 0.012 * t + 0.01 * Math.sin(t * Math.PI)));
  }
  parts.push(MeshBuilder.CreateTube("handThumb", { path: thumb, radius: 0.0108, tessellation: 7, cap: Mesh.CAP_ALL }, scene));
  const hand = Mesh.MergeMeshes(parts, true, true);
  const wrist = around(48 * DEG, rt + 0.072, -0.012);
  return { hand, wrist };
}

export class Hands {
  constructor(scene) {
    this.scene = scene;
    const m = new PBRMaterial("handSkin", scene);
    m.albedoColor = new Color3(...SKIN);
    m.metallic = 0;
    m.roughness = 0.62;
    // (A little of their own light: under the roof they'd be in deep shade.)
    m.emissiveColor = new Color3(...SKIN).scale(0.18);
    this.mat = m;
    this.sides = [];
    this.shown = false;
    this.body = null;
  }

  // Hold the wheel. `node`: what spins with it. In its space: `centre` of the
  // rim, `axis` (toward the driver), `top` (12 o'clock), `R` (to the middle of
  // the rim's tube) and `rt` (the tube's radius). `body`: the vehicle's body,
  // `eye` the driver's eye in it; `group`: rendering group (1 with the kit).
  attach({ node, centre, axis, top, R, rt, body, eye, group }) {
    this.detach();
    this.body = body;
    const a = axis.clone().normalize();
    const u = top.subtract(a.scale(Vector3.Dot(top, a))).normalize();
    const r = Vector3.Cross(u, a).normalize();
    node.computeWorldMatrix(true);
    const nodeWorld = node.getWorldMatrix();
    const invBody = Matrix.Invert(body.computeWorldMatrix(true));
    for (const s of [1, -1]) {
      const out = r.scale(s);
      const { hand, wrist } = buildHand(this.scene, rt);
      // Into the wheel's space: x out from the middle, y toward the driver,
      // z up the rim. (Mirrored for the other hand: a left hand, not a copy.)
      const at = centre.add(out.scale(R));
      const M = Matrix.FromValues(out.x, out.y, out.z, 0, a.x, a.y, a.z, 0, u.x, u.y, u.z, 0, at.x, at.y, at.z, 1);
      hand.bakeTransformIntoVertices(M);
      const wristLocal = Vector3.TransformCoordinates(wrist, M);
      hand.parent = node;
      hand.material = this.mat;
      hand.isPickable = false;
      hand.renderingGroupId = group;
      hand.alwaysSelectAsActiveMesh = true;
      // Which side it's on, from where the grip is in the body (+x is the car's right).
      const xBody = Vector3.TransformCoordinates(Vector3.TransformCoordinates(at, nodeWorld), invBody).x;
      // The elbow: low beside the seat, out of view.
      const elbow = new Vector3(eye.x + Math.sign(xBody || s) * 0.24, eye.y - 0.55, eye.z - 0.08);
      const arm = MeshBuilder.CreateCylinder("handArm", { height: 1, diameterTop: 0.058, diameterBottom: 0.075, tessellation: 10 }, this.scene);
      arm.bakeTransformIntoVertices(Matrix.Translation(0, 0.5, 0));
      arm.material = this.mat;
      arm.isPickable = false;
      arm.renderingGroupId = group;
      arm.alwaysSelectAsActiveMesh = true;
      arm.rotationQuaternion = new Quaternion();
      this.sides.push({ hand, arm, wristLocal, elbow });
    }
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
      Quaternion.FromUnitVectorsToRef(UP, d.scaleInPlace(1 / len), s.arm.rotationQuaternion);
    }
    const e = Math.round(light * 20) / 20;
    if (e !== this.light) {
      this.light = e;
      this.mat.emissiveColor.set(SKIN[0] * 0.18 * e, SKIN[1] * 0.18 * e, SKIN[2] * 0.18 * e);
    }
  }
}
