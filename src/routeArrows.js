import { Color3, DynamicTexture, Matrix, MeshBuilder, StandardMaterial, Texture } from "@babylonjs/core";
import { LANE_OFFSET } from "./world/layout.js";

// Glowing blue arrows painted on the road along the way to where you're
// going (the sat nav's route), in your lane, for the next stretch ahead.
// One flat picture drawn many times (thin instances): a single draw.

const COUNT = 14; // arrows shown at once
const EVERY = 3; // route points (2 m each) between arrows
const AHEAD = 3; // route points ahead of the car to the first one
const WIDTH = 2.2; // metres across
const LENGTH = 3.4; // metres along the road

function arrowPicture(scene) {
  const t = new DynamicTexture("routeArrowTex", { width: 128, height: 128 }, scene, true, Texture.TRILINEAR_SAMPLINGMODE);
  t.hasAlpha = true;
  t.wrapU = t.wrapV = Texture.CLAMP_ADDRESSMODE;
  const g = t.getContext();
  g.clearRect(0, 0, 128, 128);
  g.lineJoin = "round";
  g.lineCap = "round";
  // A big chevron, pointing up the picture (the way you drive).
  for (const y of [22]) {
    g.beginPath();
    g.moveTo(16, y + 80);
    g.lineTo(64, y);
    g.lineTo(112, y + 80);
    g.strokeStyle = "rgba(255, 255, 255, 0.9)";
    g.lineWidth = 30;
    g.stroke();
    g.strokeStyle = "rgb(40, 150, 255)";
    g.lineWidth = 22;
    g.stroke();
  }
  t.update(true);
  return t;
}

export class RouteArrows {
  constructor(scene, world) {
    this.world = world;
    const m = MeshBuilder.CreateGround("routeArrows", { width: WIDTH, height: LENGTH }, scene);
    const mat = new StandardMaterial("routeArrowMat", scene);
    mat.diffuseTexture = arrowPicture(scene);
    mat.useAlphaFromDiffuseTexture = true;
    // (Lit by nothing, so it glows the same by day and night.)
    mat.disableLighting = true;
    mat.emissiveColor = new Color3(1, 1, 1);
    mat.specularColor = new Color3(0, 0, 0);
    mat.zOffset = -4;
    mat.backFaceCulling = false;
    m.material = mat;
    m.isPickable = false;
    m.alwaysSelectAsActiveMesh = true;
    this.matrices = new Float32Array(COUNT * 16);
    m.thinInstanceSetBuffer("matrix", this.matrices, 16, false);
    m.thinInstanceCount = 0;
    m.setEnabled(false);
    this.mesh = m;
    this.shown = null; // the route and progress drawn now
    this.m = new Matrix();
  }

  // `guide`: { route, progress } while heading somewhere, else null.
  update(guide) {
    const pts = guide?.route?.points;
    if (!pts) {
      if (this.shown) {
        this.mesh.setEnabled(false);
        this.shown = null;
      }
      return;
    }
    if (this.shown && this.shown.route === guide.route && this.shown.progress === guide.progress) return;
    this.shown = { route: guide.route, progress: guide.progress };
    let n = 0;
    for (let k = 0; k < COUNT; k++) {
      const i = guide.progress + AHEAD + k * EVERY;
      if (i + 1 >= pts.length) break;
      const a = pts[i];
      const b = pts[i + 1];
      let fx = b.x - a.x;
      let fy = (b.y ?? 0) - (a.y ?? 0);
      let fz = b.z - a.z;
      const fl = Math.hypot(fx, fy, fz) || 1;
      fx /= fl;
      fy /= fl;
      fz /= fl;
      // Into your lane, as the self-driving keeps to it.
      const hl = Math.hypot(fx, fz) || 1;
      const island = this.world.islandAt(a.x, a.z);
      const off = a.lane ?? LANE_OFFSET;
      const lane = (island ? island.def.drive : (a.drive ?? "right")) === "left" ? -off : off;
      const x = a.x + (fz / hl) * lane;
      const z = a.z - (fx / hl) * lane;
      // (On whatever surface is there: a town street sits on its own paving.)
      const y = this.world.surfaceHeight(x, z, (a.y ?? 0) + 1) + 0.03;
      // Across (right), up and along the road.
      const rx = fz / hl;
      const rz = -fx / hl;
      const ux = rz * fy;
      const uy = rx * fz - rz * fx;
      const uz = -rx * fy;
      Matrix.FromValuesToRef(rx, 0, rz, 0, ux, uy, uz, 0, fx, fy, fz, 0, x, y, z, 1, this.m);
      this.m.copyToArray(this.matrices, n * 16);
      n++;
    }
    this.mesh.thinInstanceCount = n;
    this.mesh.thinInstanceBufferUpdated("matrix");
    this.mesh.setEnabled(n > 0);
  }
}
