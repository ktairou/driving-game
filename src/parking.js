import { Color3, Constants, FreeCamera, Frustum, Matrix, MeshBuilder, Mesh, PBRMaterial, RenderTargetTexture, StandardMaterial, Texture, Vector3, VertexData, VertexBuffer } from "@babylonjs/core";
import { rayCircle } from "./world/colliders.js";
import { rearcamDesign } from "./car/rearcam.js";
import "./parking.css";

// Reversing: a camera on the back of your car (its picture at the top of the
// screen, mirrored like a real one, with guide lines that bend as you steer)
// and parking sensors that beep faster the nearer you get to something
// behind, with a picture of which part of your back bumper is closest.
//
// The camera draws the world a second time, so it only runs while you're
// reversing, small (384 x 216 at most), and only with what's within 90 m
// behind you. Each vehicle has its own design of it (car/rearcam.js).

const GUIDE_MASK = 0x10000000; // the guide lines show only in the rear camera
const SHOW_FOR = 2; // seconds it all stays up after you stop reversing
const RANGE = 1.6; // metres: the sensors pick things up nearer than this
const RINGS = [1.6, 1.0, 0.5]; // ...lighting green, then amber, then red
const STOP = 0.3; // a steady tone nearer than this
const FAR = 90; // the camera only draws things this near
// The guide lines, in metres behind: each piece its own colour (from the design).
const GUIDES = [
  [0, 1],
  [1, 2],
  [2, 3],
];
const STEPS = 6; // pieces per metre of guide line

export class ParkingAid {
  constructor(scene, { engine, vehicle, colliders, audio, camera, settings }) {
    Object.assign(this, { scene, engine, vehicle, colliders, audio, mainCamera: camera, settings });
    this.car = null;
    this.on = false;
    this.hold = 0;
    this.beepTimer = 0;
    this.zones = [RANGE, RANGE, RANGE, RANGE];
    this.nearest = RANGE;
    this.list = [];
    this.planes = Frustum.GetPlanes(scene.getTransformMatrix());

    // The camera on the back, looking down at the road behind.
    this.cam = new FreeCamera("rearCam", Vector3.Zero(), scene, false);
    this.cam.minZ = 0.05;
    this.cam.maxZ = FAR;
    this.cam.fov = 1.25;
    this.cam.inputs.clear();
    this.cam.layerMask = 0x0fffffff | GUIDE_MASK;
    this.rtt = new RenderTargetTexture("rearCamView", { width: 384, height: 216 }, scene, false, true);
    this.rtt.activeCamera = this.cam;
    this.rtt.renderParticles = false;
    this.rtt.renderSprites = false;
    this.rtt.ignoreCameraViewport = true;
    this.rtt.getCustomRenderList = () => this._renderList();
    // (What it draws is already in linear colours, like the main view before
    // its final touches: not to be converted again, or it comes out dark.)
    this.rtt.gammaSpace = false;
    // Mirrored, as a real rear camera's picture is, so left is left.
    this.rtt.uScale = -1;
    this.rtt.uOffset = 1;

    // The guide lines: to 1 m, 2 m and 3 m, each its own colour (set with the design).
    this.guides = GUIDES.map((_, i) => {
      const m = new Mesh(`rearGuide${i}`, scene);
      const mat = new StandardMaterial(`rearGuideMat${i}`, scene);
      mat.disableLighting = true;
      mat.emissiveColor = new Color3(1, 1, 1);
      mat.diffuseColor = Color3.Black();
      mat.specularColor = Color3.Black();
      mat.backFaceCulling = false;
      mat.fogEnabled = false;
      // (Drawn last and over the picture, as the lines on a real one are:
      // never hidden, so no depth wipe is needed for them; see cabin.js.)
      mat.depthFunction = Constants.ALWAYS;
      mat.disableDepthWrite = true;
      m.material = mat;
      m.layerMask = GUIDE_MASK;
      m.renderingGroupId = 2;
      m.isPickable = false;
      m.alwaysSelectAsActiveMesh = true;
      m.setEnabled(false);
      return m;
    });
    this.guideSteer = null;
    this.rtt.setRenderingAutoClearDepthStencil(2, false);
    scene.setRenderingAutoClearDepthStencil(2, false, false, false);

    // Its picture on the screen: a flat square just in front of your view,
    // sized to fill the frame drawn round it on the page.
    this.screen = MeshBuilder.CreatePlane("rearCamScreen", { size: 1 }, scene);
    // (Unlit PBR, which takes the picture's colours as they are; a standard
    // material would treat them as screen colours and darken them.)
    const sm = new PBRMaterial("rearCamScreenMat", scene);
    sm.unlit = true;
    sm.albedoTexture = this.rtt;
    sm.albedoColor = new Color3(1, 1, 1);
    sm.backFaceCulling = false;
    sm.fogEnabled = false;
    sm.disableDepthWrite = true;
    // (Over everything, drawn last, without wiping the depth part way through
    // the frame, which makes iPads flicker: see cabin.js.)
    sm.depthFunction = Constants.ALWAYS;
    scene.setRenderingAutoClearDepthStencil(3, false, false, false);
    this.screen.material = sm;
    this.screen.parent = camera;
    this.screen.renderingGroupId = 3;
    this.screen.isPickable = false;
    this.screen.alwaysSelectAsActiveMesh = true;
    this.screen.setEnabled(false);

    this._buildUi();
  }

  _buildUi() {
    const el = document.createElement("div");
    el.className = "park";
    el.hidden = true;
    el.innerHTML = `<div class="park-cam"><span class="park-label"></span><span class="park-strip"></span></div>
      <div class="park-sense"><b class="park-dist">Clear</b></div>`;
    document.getElementById("hud").appendChild(el);
    this.el = el;
    this.frame = el.querySelector(".park-cam");
    this.labelEl = el.querySelector(".park-label");
    this.stripEl = el.querySelector(".park-strip");
    this.sense = el.querySelector(".park-sense");
    this.distEl = el.querySelector(".park-dist");
    this.bars = [];
    this.shownBars = "";
    this.shownDist = "";
  }

  // The sensor picture: the car from above with the sensors' rings behind it,
  // as bars, as arcs (a bigger, more detailed car for "above"), or three
  // lights for the stuck-on kind.
  _sensorSvg(kind) {
    if (kind === "leds") {
      const leds = [0, 1, 2].map((k) => `<circle class="r${k}" data-k="${k}" cx="${18 + k * 22}" cy="14" r="7"/>`).join("");
      return `<svg viewBox="0 0 80 28" width="84" height="30" aria-hidden="true">${leds}</svg>`;
    }
    if (kind === "bars") {
      // Four columns (left to right across the back bumper), three rings each.
      let bars = "";
      for (let i = 0; i < 4; i++) {
        const x = 14 + i * 16;
        const sag = [0, 4, 4, 0][i];
        for (let k = 0; k < 3; k++) bars += `<rect class="r${k}" data-i="${i}" data-k="${k}" x="${x}" y="${50 + sag + (2 - k) * 9}" width="13" height="6" rx="2"/>`;
      }
      return `<svg viewBox="0 0 92 90" width="100" height="98" aria-hidden="true">
          <rect class="park-car" x="24" y="4" width="44" height="42" rx="9"/>
          <rect class="park-glass" x="30" y="30" width="32" height="9" rx="3"/>
          ${bars}</svg>`;
    }
    // Arcs round the back: ring k between two radii, column i a quarter of
    // the way round (from the left back corner to the right one).
    const cx = 46;
    const cy = 40;
    const pt = (r, deg) => `${(cx + r * Math.cos((deg * Math.PI) / 180)).toFixed(1)} ${(cy + r * Math.sin((deg * Math.PI) / 180)).toFixed(1)}`;
    let arcs = "";
    for (let i = 0; i < 4; i++) {
      const a0 = 150 - i * 30 - 2;
      const a1 = a0 - 26;
      for (let k = 0; k < 3; k++) {
        const ri = [34, 26, 18][k];
        const ro = ri + 6;
        arcs += `<path class="r${k}" data-i="${i}" data-k="${k}" d="M${pt(ro, a0)} A${ro} ${ro} 0 0 0 ${pt(ro, a1)} L${pt(ri, a1)} A${ri} ${ri} 0 0 1 ${pt(ri, a0)} Z"/>`;
      }
    }
    const big = kind === "above";
    const car = big
      ? `<rect class="park-car" x="28" y="0" width="36" height="46" rx="10"/>
         <rect class="park-glass" x="32" y="8" width="28" height="9" rx="3"/>
         <rect class="park-glass" x="32" y="33" width="28" height="7" rx="3"/>
         <rect class="park-car" x="24" y="14" width="5" height="4" rx="1.5"/><rect class="park-car" x="63" y="14" width="5" height="4" rx="1.5"/>`
      : `<rect class="park-car" x="30" y="4" width="32" height="40" rx="9"/>
         <rect class="park-glass" x="34" y="31" width="24" height="7" rx="3"/>`;
    return `<svg viewBox="0 0 92 90" width="${big ? 120 : 100}" height="${big ? 118 : 98}" aria-hidden="true">${car}${arcs}</svg>`;
  }

  // The camera's look in this vehicle (car/rearcam.js): the frame, the
  // words on it, the sensor picture, the picture itself and the lines.
  _applyDesign(d) {
    this.design = d;
    const f = this.frame;
    f.style.width = `min(${d.width}px, ${d.width > 380 ? 50 : 40}vw)`;
    f.style.aspectRatio = String(d.aspect);
    f.style.borderWidth = `${d.border}px`;
    f.style.borderColor = d.frameColour;
    f.style.borderRadius = `${d.radius}px`;
    f.className = `park-cam park-${d.kind} f-${d.font}${d.grain ? " grain" : ""}`;
    this.labelEl.textContent = d.label ?? "";
    this.labelEl.hidden = !d.label;
    this.labelEl.style.color = d.kind === "super" ? d.accent : "";
    this.stripEl.textContent = d.strip ?? "";
    this.stripEl.hidden = !d.strip;
    this.sense.style.order = d.sensorLeft ? "-1" : "1";
    this.sense.className = `park-sense s-${d.sensor} k-${d.kind} f-${d.font}`;
    this.sense.querySelector("svg")?.remove();
    this.sense.insertAdjacentHTML("afterbegin", this._sensorSvg(d.sensor));
    this.bars = [...this.sense.querySelectorAll("[data-k]")];
    this.shownBars = "";
    // The picture: its size (and so its shape), how sharp, its colour.
    const [w, h] = d.view;
    const size = this.rtt.getSize();
    if (size.width !== w || size.height !== h) this.rtt.resize({ width: w, height: h });
    this.rtt.updateSamplingMode(d.blocky ? Texture.NEAREST_SAMPLINGMODE : Texture.BILINEAR_SAMPLINGMODE);
    this.screen.material.albedoColor.set(...d.tint);
    this.cam.fov = d.fov;
    // (Its projection made for the picture's own shape: left to itself the
    // camera takes the screen's, and the picture would come out stretched.)
    const engine = this.engine;
    const reverse = engine.useReverseDepthBuffer;
    this.proj ??= new Matrix();
    const perspective = this.scene.useRightHandedSystem ? Matrix.PerspectiveFovRHToRef : Matrix.PerspectiveFovLHToRef;
    perspective(d.fov, w / h, reverse ? this.cam.maxZ : this.cam.minZ, reverse ? this.cam.minZ : this.cam.maxZ, this.proj, true, engine.isNDCHalfZRange, 0, reverse);
    this.cam.freezeProjectionMatrix(this.proj);
    this.guides.forEach((m, i) => m.material.emissiveColor.copyFrom(Color3.FromHexString(d.lines[i])));
    this.guideSteer = null;
  }

  // Use this vehicle (its garage entry gives the design): the camera goes on
  // its back, the lines on the road behind it.
  setCar(car, entry = null) {
    this.car = car;
    const g = car.geometry;
    this.rear = g.rear ?? g.rearZ - 0.95;
    this.halfWidth = g.halfWidth ?? g.halfTrack + 0.15;
    this.rearAxle = g.rearZ;
    this.wheelbase = g.frontZ - g.rearZ;
    const d = rearcamDesign(entry);
    const height = g.height ?? 1.25;
    this.cam.parent = car.root;
    this.cam.position.set(0, Math.min(1.6, Math.max(0.6, height * d.high)), this.rear - 0.04);
    this.cam.rotation.set(d.tilt, Math.PI, 0);
    for (const m of this.guides) m.parent = car.root;
    this._applyDesign(d);
  }

  // Each frame. `reversing`: going backwards or holding Reverse; `allowed`:
  // you're driving (not on foot, not in a menu); `dynamic`: the moving
  // things you could hit (traffic.colliders() and people.colliders()).
  update(dt, { reversing, allowed, dynamic }) {
    this.hold = reversing ? SHOW_FOR : Math.max(0, this.hold - dt);
    const on = allowed && !!this.car && this.hold > 0;
    if (on !== this.on) this._show(on);
    if (!on) return;
    this._sense(dynamic);
    this._beep(dt);
    this._drawGuides();
    this._placeScreen();
    this._drawUi();
  }

  _show(on) {
    this.on = on;
    this.el.hidden = !on;
    this.screen.setEnabled(on);
    for (const m of this.guides) m.setEnabled(on);
    const targets = this.scene.customRenderTargets;
    const i = targets.indexOf(this.rtt);
    if (on && i < 0) targets.push(this.rtt);
    if (!on && i >= 0) targets.splice(i, 1);
    this.beepTimer = 0;
    this.shownBars = "";
    this.shownDist = "";
  }

  // What the camera draws: what's in its view and within 90 m (the render
  // target itself checks neither).
  _renderList() {
    const list = this.list;
    list.length = 0;
    this.cam.computeWorldMatrix(true);
    this.cam.getViewMatrix(true);
    this.cam.getProjectionMatrix(true);
    Frustum.GetPlanesToRef(this.cam.getTransformationMatrix(), this.planes);
    const p = this.cam.globalPosition;
    for (const m of this.scene.meshes) {
      if (m === this.screen || m.renderingGroupId === 1 || !m.isEnabled() || !m.isVisible || !m.subMeshes?.length) continue;
      const bs = m.getBoundingInfo().boundingSphere;
      if (!m.infiniteDistance && Vector3.Distance(bs.centerWorld, p) - bs.radiusWorld > FAR) continue;
      if (!m.infiniteDistance && !m.alwaysSelectAsActiveMesh && !m.isInFrustum(this.planes)) continue;
      list.push(m);
    }
    return list;
  }

  // The sensors: four, along the back bumper, each looking back (the outer
  // two a little outwards) for the nearest thing up to 1.6 m away.
  _sense(dynamic) {
    const v = this.vehicle;
    const s = Math.sin(v.heading);
    const c = Math.cos(v.heading);
    let nearest = RANGE;
    for (let i = 0; i < 4; i++) {
      const lx = [-0.8, -0.3, 0.3, 0.8][i] * this.halfWidth;
      const a = [-0.45, -0.15, 0.15, 0.45][i];
      // (Local x is to the right, z forwards: to the world.)
      const x = v.x + lx * c + this.rear * s;
      const z = v.z - lx * s + this.rear * c;
      const ldx = Math.sin(a);
      const ldz = -Math.cos(a);
      const dx = ldx * c + ldz * s;
      const dz = -ldx * s + ldz * c;
      let d = this.colliders.rayDistance(x, z, dx, dz, RANGE, v.y);
      for (const o of dynamic) {
        if (Math.abs(o.x - x) > RANGE + o.r || Math.abs(o.z - z) > RANGE + o.r) continue;
        if (Math.abs((o.car?.y ?? o.person?.y ?? v.y) - v.y) > 3) continue;
        const t = rayCircle(x, z, dx, dz, o.x, o.z, o.r);
        if (t < d) d = t;
      }
      this.zones[i] = d;
      nearest = Math.min(nearest, d);
    }
    this.nearest = nearest;
  }

  // Pips, faster as you get nearer; a steady tone when very close.
  _beep(dt) {
    this.beepTimer -= dt;
    const d = this.nearest;
    if (d >= RANGE - 0.05 || this.beepTimer > 0) return;
    if (d < STOP) {
      this.audio.parkBeep(0.12);
      this.beepTimer = 0.1;
    } else {
      this.audio.parkBeep(0.07);
      this.beepTimer = 0.12 + (d - STOP) * 0.5;
    }
  }

  // The guide lines on the road: where the back corners will go as you
  // reverse with the wheels as they're turned now (a curve round the point
  // the car turns about, on the line of its back wheels).
  // (Some designs' lines stay straight whatever the wheels do.)
  _drawGuides() {
    const d = this.design;
    const steer = d.bend ? this.vehicle.steer : 0;
    if (this.guideSteer !== null && Math.abs(steer - this.guideSteer) < 0.004) return;
    this.guideSteer = steer;
    const t = Math.tan(steer);
    const R = Math.abs(t) > 1e-3 ? this.wheelbase / t : Infinity;
    // Where a point now at (x0, back bumper) is after reversing s metres.
    const at = (x0, s) => {
      if (!Number.isFinite(R)) return [x0, this.rear - s];
      const phi = -s / R;
      const px = x0 - R;
      const pz = this.rear - this.rearAxle;
      const cs = Math.cos(phi);
      const sn = Math.sin(phi);
      return [R + px * cs + pz * sn, this.rearAxle - px * sn + pz * cs];
    };
    const Y = 0.03;
    const LINE = d.lineWidth;
    GUIDES.forEach(([s0, s1], gi) => {
      const pos = [];
      const idx = [];
      const quad = (a, b, c2, d) => {
        const n = pos.length / 3;
        pos.push(a[0], Y, a[1], b[0], Y, b[1], c2[0], Y, c2[1], d[0], Y, d[1]);
        idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
      };
      // Down each side (and the middle, for a tow bar), in pieces; every
      // other piece left out for dashed lines.
      for (const side of d.centre ? [-1, 0, 1] : [-1, 1]) {
        const x0 = side * this.halfWidth;
        const n = Math.round((s1 - s0) * STEPS);
        for (let k = 0; k < n; k++) {
          if (d.dashed && k % 2 === 1) continue;
          const a = at(x0, s0 + (k / n) * (s1 - s0));
          const b = at(x0, s0 + ((k + 1) / n) * (s1 - s0));
          // Across the line, square to its way.
          const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
          const ox = ((b[1] - a[1]) / len) * (LINE / 2);
          const oz = (-(b[0] - a[0]) / len) * (LINE / 2);
          quad([a[0] - ox, a[1] - oz], [a[0] + ox, a[1] + oz], [b[0] + ox, b[1] + oz], [b[0] - ox, b[1] - oz]);
        }
        // A short mark inwards where this colour ends.
        if (!d.marks || side === 0) continue;
        const e = at(x0, s1);
        const i0 = at(x0 - side * 0.4, s1);
        quad([e[0], e[1] - LINE / 2], [e[0], e[1] + LINE / 2], [i0[0], i0[1] + LINE / 2], [i0[0], i0[1] - LINE / 2]);
      }
      const m = this.guides[gi];
      if (m.getTotalVertices() === pos.length / 3) m.updateVerticesData(VertexBuffer.PositionKind, pos);
      else {
        const vd = new VertexData();
        vd.positions = pos;
        vd.indices = idx;
        vd.applyToMesh(m, true);
      }
      m.refreshBoundingInfo();
    });
  }

  // Puts the picture exactly inside its frame on the page: the frame's
  // inside, from the page to the view, at 0.5 m in front of your eye.
  _placeScreen() {
    const cam = this.mainCamera;
    const canvas = this.engine.getRenderingCanvas();
    const cr = canvas.getBoundingClientRect();
    const fr = this.frame.getBoundingClientRect();
    const b = this.design.border; // the frame's border
    const x0 = ((fr.left + b - cr.left) / cr.width) * 2 - 1;
    const x1 = ((fr.right - b - cr.left) / cr.width) * 2 - 1;
    const y0 = 1 - ((fr.bottom - b - cr.top) / cr.height) * 2;
    const y1 = 1 - ((fr.top + b - cr.top) / cr.height) * 2;
    const D = 0.5;
    const hh = D * Math.tan(cam.fov / 2);
    const hw = hh * this.engine.getAspectRatio(cam);
    this.screen.position.set(((x0 + x1) / 2) * hw, ((y0 + y1) / 2) * hh, D);
    this.screen.scaling.set((x1 - x0) * hw, (y1 - y0) * hh, 1);
  }

  // How far the nearest thing is, in words.
  get words() {
    const d = this.nearest;
    return d >= RANGE - 0.05 ? "Clear" : d < STOP ? "STOP" : this.settings.units === "mph" ? `${(d * 3.28084).toFixed(1)} ft` : `${d.toFixed(1)} m`;
  }

  _drawUi() {
    // Which rings are lit, as one string, so the page is only touched on a
    // change. (The three lights of the stuck-on kind: by the nearest.)
    let lit = "";
    for (let i = 0; i < 4; i++) for (let k = 0; k < 3; k++) lit += this.zones[i] < RINGS[k] ? "1" : "0";
    for (let k = 0; k < 3; k++) lit += this.nearest < RINGS[k] ? "1" : "0";
    if (lit !== this.shownBars) {
      this.shownBars = lit;
      this.bars.forEach((r) => r.classList.toggle("on", lit[r.dataset.i === undefined ? 12 + +r.dataset.k : +r.dataset.i * 3 + +r.dataset.k] === "1"));
    }
    const d = this.nearest;
    const text = this.words;
    if (text !== this.shownDist) {
      this.shownDist = text;
      this.distEl.textContent = text;
      this.distEl.className = `park-dist${d < STOP ? " stop" : d < RINGS[1] ? " near" : ""}`;
    }
  }
}
