import { Color3, Constants, DynamicTexture, FreeCamera, Frustum, Matrix, Mesh, MeshBuilder, PBRMaterial, RenderTargetTexture, StandardMaterial, Texture, TransformNode, Vector3 } from "@babylonjs/core";
import { WHEEL_RADIUS } from "./car/carModel.js";
import { driveLog } from "./drives.js";

// "My drives" on the TVs at home: your drives played back in 3D, at their
// real speed. A copy of your car drives each recorded route through the real
// world, filmed by a camera of its own (following behind, now and then from
// the roadside), and its picture goes onto the TV you're watching, with the
// drive's name, your speed and a little map of the route on top.
//
// Only one TV plays at a time (the one in the room you're in): the picture is
// made only while it's on screen, small and every other frame, as the world
// is drawn twice to make it.

const REPLAY_MASK = 0x20000000; // the replay car: seen only by the replay camera
const OVERLAY_MASK = 0x40000000; // the writing and map over the picture
const FAR = 420; // metres the replay camera sees
const HOLD = 3; // seconds on the last frame before the next drive
const STEADY = 18; // m/s, for drives saved before speeds were kept
const CHASE_FOR = 14; // seconds behind the car...
const SIDE_FOR = 6; // ...then from the roadside

// A drive's samples, unpacked: { t[], x[], z[], y[] (or null), h[], v[], dur }.
const unpacked = new WeakMap();
function samplesOf(d) {
  const key = d.s ? d.s.length : d.pts.length;
  const had = unpacked.get(d);
  if (had && had.key === key) return had;
  let out;
  if (d.s && d.s.length > 1) {
    const s = d.s;
    out = { key, t: [], x: [], z: [], y: [], h: [], v: [] };
    for (const [t, x, z, y, h, v] of s) {
      out.t.push(t / 10);
      out.x.push(x / 10);
      out.z.push(z / 10);
      out.y.push(y / 10);
      out.h.push(h / 1000);
      out.v.push(v / 10);
    }
  } else {
    // Only the route: along it at a steady speed.
    out = { key, t: [], x: [], z: [], y: null, h: [], v: [] };
    let t = 0;
    d.pts.forEach(([x, z], i) => {
      if (i) t += Math.hypot(x - d.pts[i - 1][0], z - d.pts[i - 1][1]) / STEADY;
      const [ax, az] = d.pts[Math.max(0, i - 1)];
      const [bx, bz] = d.pts[Math.min(d.pts.length - 1, i + 1)];
      out.t.push(t);
      out.x.push(x);
      out.z.push(z);
      out.h.push(Math.atan2(bx - ax, bz - az));
      out.v.push(STEADY);
    });
  }
  out.dur = out.t[out.t.length - 1];
  unpacked.set(d, out);
  return out;
}

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// Where the car was at time t: between two samples, a smooth curve that
// leaves each the way the car was pointing (and as fast as it was going).
function poseAt(S, t, out) {
  const n = S.t.length;
  if (t <= S.t[0]) t = S.t[0];
  if (t >= S.t[n - 1]) t = S.t[n - 1];
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (S.t[mid] <= t) lo = mid;
    else hi = mid;
  }
  const i = lo;
  const j = Math.min(n - 1, i + 1);
  const span = S.t[j] - S.t[i] || 1;
  const u = Math.min(1, Math.max(0, (t - S.t[i]) / span));
  // (Hermite: each end's slope is its direction times its speed.)
  const dist = Math.hypot(S.x[j] - S.x[i], S.z[j] - S.z[i]);
  const k0 = Math.min(dist * 1.5, S.v[i] * span);
  const k1 = Math.min(dist * 1.5, S.v[j] * span);
  const u2 = u * u;
  const u3 = u2 * u;
  const h00 = 2 * u3 - 3 * u2 + 1;
  const h10 = u3 - 2 * u2 + u;
  const h01 = -2 * u3 + 3 * u2;
  const h11 = u3 - u2;
  out.x = h00 * S.x[i] + h10 * Math.sin(S.h[i]) * k0 + h01 * S.x[j] + h11 * Math.sin(S.h[j]) * k1;
  out.z = h00 * S.z[i] + h10 * Math.cos(S.h[i]) * k0 + h01 * S.z[j] + h11 * Math.cos(S.h[j]) * k1;
  out.y = S.y ? S.y[i] + (S.y[j] - S.y[i]) * u : null;
  out.h = S.h[i] + wrap(S.h[j] - S.h[i]) * u;
  out.v = S.v[i] + (S.v[j] - S.v[i]) * u;
  return out;
}

export class DriveReplay {
  constructor(scene, world) {
    this.scene = scene;
    this.world = world;
    this.car = null; // the car the copy was made from
    this.copy = null; // { root, wheels: [{ steer, spin, front }] }
    this.scr = null; // the screen being played on
    this.seen = 0; // seconds since it was last asked for (it stops itself when not)
    this.list = [];
    this.pose = { x: 0, z: 0, y: 0, h: 0, v: 0 };
    this.cam = new FreeCamera("replayCam", new Vector3(0, 10, 0), scene, false);
    this.cam.minZ = 0.15;
    this.cam.maxZ = FAR;
    this.cam.fov = 0.85;
    this.cam.inputs.clear();
    this.cam.layerMask = 0x0fffffff | REPLAY_MASK | OVERLAY_MASK;
    this.camPos = new Vector3();
    this.camTarget = new Vector3();
    this.planes = Frustum.GetPlanes(scene.getTransformMatrix());
    this.size = [448, 252];
    this.rtt = new RenderTargetTexture("replayView", { width: this.size[0], height: this.size[1] }, scene, false, true);
    this.rtt.activeCamera = this.cam;
    this.rtt.renderParticles = false;
    this.rtt.renderSprites = false;
    this.rtt.ignoreCameraViewport = true;
    this.rtt.refreshRate = 2; // (every other frame)
    this.rtt.getCustomRenderList = () => this._renderList();
    // (Already in linear colours, like the main view before its final touches.)
    this.rtt.gammaSpace = false;
    this.rtt.setRenderingAutoClearDepthStencil(2, false);
    // The TV's picture while it plays (unlit: the colours as they are).
    this.mat = new PBRMaterial("replayScreenMat", scene);
    this.mat.unlit = true;
    this.mat.albedoTexture = this.rtt;
    this.mat.albedoColor = new Color3(1, 1, 1);
    this.mat.fogEnabled = false;
    // The writing and little map over the picture: a sheet just in front of the camera.
    // (One picture for each shape of screen: a TV's, and the cinema's wide one.)
    this.overlayTexes = {};
    this.overlayTex = this._overlayTex(512, 288);
    this._overlayTex(640, 200);
    const om = new StandardMaterial("replayOverlayMat", scene);
    om.disableLighting = true;
    om.emissiveTexture = this.overlayTex;
    om.opacityTexture = this.overlayTex;
    this.overlayMat = om;
    om.diffuseColor = Color3.Black();
    om.specularColor = Color3.Black();
    om.backFaceCulling = false;
    om.fogEnabled = false;
    om.depthFunction = Constants.ALWAYS;
    om.disableDepthWrite = true;
    this.overlay = MeshBuilder.CreatePlane("replayOverlay", { size: 1 }, scene);
    this.overlay.material = om;
    this.overlay.parent = this.cam;
    this.overlay.layerMask = OVERLAY_MASK;
    this.overlay.renderingGroupId = 2;
    this.overlay.isPickable = false;
    this.overlay.alwaysSelectAsActiveMesh = true;
    this.overlay.setEnabled(false);
    this.overlayDue = 0;
    this.mapKey = null;
    this.mapCanvas = null;
    this.shot = { kind: "chase", left: CHASE_FOR, x: 0, y: 0, z: 0 };
    this.snap = true;
    scene.onBeforeRenderObservable.add(() => this._watch());
  }

  _overlayTex(w, h) {
    const key = `${w}x${h}`;
    if (!this.overlayTexes[key]) {
      const t = new DynamicTexture(`replayOverlay${key}`, { width: w, height: h }, this.scene, false);
      t.hasAlpha = true;
      // (Drawn once now: a picture never drawn isn't "ready", and the game waits for it.)
      t.getContext().clearRect(0, 0, w, h);
      t.update(false);
      this.overlayTexes[key] = t;
    }
    return this.overlayTexes[key];
  }

  // The car to copy (main.js, at the start and after a swap).
  setCar(car) {
    if (this.car === car) return;
    this.car = car;
    if (this.copy) {
      this.copy.root.dispose(false, false);
      this.copy = null;
    }
  }

  // A copy of the car's nodes and meshes (sharing their shapes and paint),
  // seen only by the replay camera.
  _makeCopy() {
    const car = this.car;
    const map = new Map();
    const copy = (node, parent) => {
      const c = node.clone(`${node.name}_replay`, parent, true);
      if (!c) return;
      map.set(node, c);
      if (c instanceof Mesh) {
        c.layerMask = REPLAY_MASK;
        c.isPickable = false;
        c.setEnabled(node.isEnabled(false));
        c.isVisible = node.isVisible;
      }
      for (const ch of node.getChildren(undefined, true)) if (ch instanceof TransformNode) copy(ch, c);
    };
    copy(car.root, null);
    const root = map.get(car.root);
    // (The cockpit's insides only show in the driver's view: leave them out.)
    for (const m of root.getChildMeshes(false)) if (m.renderingGroupId === 1) m.setEnabled(false);
    const wheels = (car.wheels ?? []).map((w) => ({ steer: map.get(w.steer), spin: map.get(w.spin), front: w.front })).filter((w) => w.spin);
    this.copy = { root, meshes: root.getChildMeshes(false), wheels };
    root.setEnabled(false);
  }

  // How many drives there are to play.
  get count() {
    return driveLog.list().length;
  }

  // Called each frame by the screen showing "My drives" (homeScreens.js),
  // while you're in its room. Returns false if there's nothing to play.
  play(scr, dt) {
    const list = driveLog.list();
    if (!list.length || !this.car) return false;
    if (this.scr !== scr) this._start(scr);
    this.seen = 0;
    const rp = (scr.rp ??= { i: 0, t: 0 });
    let d = list[rp.i % list.length];
    let S = samplesOf(d);
    rp.t += dt;
    if (rp.t > S.dur + HOLD) {
      rp.i = (rp.i + 1) % list.length;
      rp.t = 0;
      d = list[rp.i];
      S = samplesOf(d);
      this.snap = true;
    }
    this._place(S, Math.min(rp.t, S.dur), dt);
    if ((this.overlayDue -= dt) <= 0) {
      this.overlayDue = 0.25;
      this._drawOverlay(d, S, rp, list.length);
    }
    return true;
  }

  // The next drive, now (the TV's Next drive button).
  next(scr) {
    const rp = (scr.rp ??= { i: 0, t: 0 });
    rp.i = (rp.i + 1) % Math.max(1, driveLog.list().length);
    rp.t = 0;
    this.snap = true;
    this.overlayDue = 0;
  }

  _start(scr) {
    if (this.scr) this._stop();
    if (!this.copy) this._makeCopy();
    this.scr = scr;
    this.snap = true;
    this.overlayDue = 0;
    // The picture the shape of this screen (the cinema's is wide).
    const W = scr.width;
    const H = scr.height;
    const size = W / H > 2 ? [640, 200] : [448, 252];
    if (size[0] !== this.size[0]) {
      this.size = size;
      this.rtt.resize({ width: size[0], height: size[1] });
    }
    this.aspect = size[0] / size[1];
    this.overlayTex = this.aspect > 2 ? this._overlayTex(640, 200) : this._overlayTex(512, 288);
    this.overlayMat.emissiveTexture = this.overlayTex;
    this.overlayMat.opacityTexture = this.overlayTex;
    this.mapKey = null;
    for (const p of scr.planes ?? []) p.material = this.mat;
    this.copy.root.setEnabled(true);
    this.overlay.setEnabled(true);
    const targets = this.scene.customRenderTargets;
    if (!targets.includes(this.rtt)) targets.push(this.rtt);
  }

  _stop() {
    const scr = this.scr;
    if (!scr) return;
    for (const p of scr.planes ?? []) p.material = scr.mat;
    this.scr = null;
    this.copy?.root.setEnabled(false);
    this.overlay.setEnabled(false);
    const targets = this.scene.customRenderTargets;
    const i = targets.indexOf(this.rtt);
    if (i >= 0) targets.splice(i, 1);
  }

  // Stops by itself once nothing has asked for it for a moment (you left the
  // room, turned the TV off or changed the channel).
  _watch() {
    if (!this.scr) return;
    // (A slow frame, say while new shaders are made, counts as a short one:
    // it's frames without a call that mean nobody's watching.)
    this.seen += Math.min(0.05, this.scene.getEngine().getDeltaTime() / 1000);
    if (this.seen > 0.25) this._stop();
  }

  // The car where it was at time t, its wheels turning, and the camera on it.
  _place(S, t, dt) {
    const p = poseAt(S, t, this.pose);
    const world = this.world;
    const y = world.surfaceHeight(p.x, p.z, p.y ?? undefined);
    const fx = Math.sin(p.h);
    const fz = Math.cos(p.h);
    const ahead = world.surfaceHeight(p.x + fx * 1.4, p.z + fz * 1.4, y);
    const behind = world.surfaceHeight(p.x - fx * 1.4, p.z - fz * 1.4, y);
    const { root, wheels } = this.copy;
    root.position.set(p.x, y, p.z);
    root.rotation.set(-Math.atan2(ahead - behind, 2.8), p.h, 0);
    // (Steering from how fast it's turning.)
    const later = poseAt(S, Math.min(S.dur, t + 0.25), { x: 0, z: 0, y: 0, h: 0, v: 0 });
    const turn = wrap(later.h - p.h) / 0.25;
    const steer = Math.max(-0.5, Math.min(0.5, (turn * 2.7) / Math.max(3, p.v)));
    this.spin = ((this.spin ?? 0) + (p.v * dt) / WHEEL_RADIUS) % (Math.PI * 2);
    for (const w of wheels) {
      w.spin.rotation.x = this.spin;
      if (w.front && w.steer) w.steer.rotation.y = steer;
    }
    this._film(S, t, p, y, dt);
  }

  _film(S, t, p, y, dt) {
    const world = this.world;
    const shot = this.shot;
    shot.left -= dt;
    if (this.snap) {
      shot.kind = "chase";
      shot.left = CHASE_FOR;
    } else if (shot.left <= 0) {
      if (shot.kind === "chase" && p.v > 4 && S.dur - t > SIDE_FOR) {
        // A spot by the road a few seconds ahead, off to one side, looking back.
        const fut = poseAt(S, Math.min(S.dur, t + 3.5), { x: 0, z: 0, y: 0, h: 0, v: 0 });
        const side = Math.random() < 0.5 ? -1 : 1;
        const sx = fut.x + Math.cos(fut.h) * 8 * side;
        const sz = fut.z - Math.sin(fut.h) * 8 * side;
        Object.assign(shot, { kind: "side", left: SIDE_FOR, x: sx, z: sz, y: world.getHeight(sx, sz) + 1.6 });
      } else {
        shot.kind = "chase";
        shot.left = CHASE_FOR;
        this.snap = true;
      }
    }
    const fx = Math.sin(p.h);
    const fz = Math.cos(p.h);
    const cam = this.cam;
    if (shot.kind === "side") {
      this.camPos.set(shot.x, shot.y, shot.z);
      this.camTarget.set(p.x, y + 0.8, p.z);
      const d = Vector3.Distance(this.camPos, this.camTarget);
      cam.fov = Math.max(0.3, Math.min(0.9, 2 * Math.atan(5 / d)));
    } else {
      const back = 6.5 + Math.min(1.5, p.v / 20);
      const wx = p.x - fx * back;
      const wz = p.z - fz * back;
      const wy = Math.max(world.getHeight(wx, wz, y + 1), y) + 2.3;
      if (this.snap) this.camPos.set(wx, wy, wz);
      else {
        const k = 1 - Math.exp(-dt * 5);
        this.camPos.x += (wx - this.camPos.x) * k;
        this.camPos.y += (wy - this.camPos.y) * (1 - Math.exp(-dt * 3));
        this.camPos.z += (wz - this.camPos.z) * k;
      }
      this.camTarget.set(p.x + fx * 2.5, y + 0.9, p.z + fz * 2.5);
      cam.fov = 0.85;
    }
    this.snap = false;
    cam.position.copyFrom(this.camPos);
    cam.setTarget(this.camTarget);
    // Its projection made for the picture's own shape: left to itself the
    // camera takes the screen's, and the picture would come out stretched.
    const engine = this.scene.getEngine();
    const reverse = engine.useReverseDepthBuffer;
    const perspective = this.scene.useRightHandedSystem ? Matrix.PerspectiveFovRHToRef : Matrix.PerspectiveFovLHToRef;
    this.proj ??= new Matrix();
    perspective(cam.fov, this.aspect, reverse ? cam.maxZ : cam.minZ, reverse ? cam.minZ : cam.maxZ, this.proj, true, engine.isNDCHalfZRange, 0, reverse);
    cam.freezeProjectionMatrix(this.proj);
    // The writing sheet: 1 m in front, filling the view. (Upside down to the
    // plane's own way of facing, so it reads the right way round.)
    const h = 2 * Math.tan(cam.fov / 2);
    this.overlay.position.set(0, 0, 1);
    this.overlay.scaling.set(h * this.aspect, -h, 1);
  }

  // What the replay camera draws: what's in its view and in range, never the
  // TV it's playing on (a picture can't be drawn into itself).
  _renderList() {
    const list = this.list;
    list.length = 0;
    const cam = this.cam;
    cam.computeWorldMatrix(true);
    cam.getViewMatrix(true);
    cam.getProjectionMatrix(true);
    Frustum.GetPlanesToRef(cam.getTransformationMatrix(), this.planes);
    const p = cam.globalPosition;
    // The car copy and the writing: always, placed where they are now (the
    // main view never draws them, so nothing else brings them up to date).
    for (const m of [...(this.copy?.meshes ?? []), this.overlay]) {
      if (!m.isEnabled() || !m.isVisible || !m.subMeshes?.length) continue;
      m.computeWorldMatrix(true);
      list.push(m);
    }
    for (const m of this.scene.meshes) {
      if (m.material === this.mat || m.renderingGroupId === 1 || !m.isEnabled() || !m.isVisible || !m.subMeshes?.length) continue;
      if ((m.layerMask & cam.layerMask) === 0 || m.layerMask === REPLAY_MASK || m === this.overlay) continue;
      const bs = m.getBoundingInfo().boundingSphere;
      if (!m.infiniteDistance && Vector3.Distance(bs.centerWorld, p) - bs.radiusWorld > FAR) continue;
      if (!m.infiniteDistance && !m.alwaysSelectAsActiveMesh && !m.isInFrustum(this.planes)) continue;
      list.push(m);
    }
    return list;
  }

  // The drive's name and time, the speed, and the route with the car on it.
  _drawOverlay(d, S, rp, count) {
    const tex = this.overlayTex;
    const { width: W, height: H } = tex.getSize();
    const g = tex.getContext();
    g.clearRect(0, 0, W, H);
    const shade = "rgba(0,0,0,0.5)";
    g.fillStyle = shade;
    g.fillRect(0, 0, W, 34);
    g.fillStyle = "#fff";
    g.font = "bold 20px sans-serif";
    g.fillText(`MY DRIVES  ${(rp.i % count) + 1} of ${count}`, 14, 24);
    g.font = "18px sans-serif";
    const when = d === driveLog.cur ? "Now" : stamp(d.start);
    const right = `${when} · ${d.km.toFixed(1)} km`;
    g.fillText(right, W - g.measureText(right).width - 14, 24);
    // Speed, bottom left.
    const kmh = Math.round(this.pose.v * 3.6);
    g.fillStyle = shade;
    g.fillRect(12, H - 58, 132, 46);
    g.fillStyle = "#fff";
    g.font = "bold 32px sans-serif";
    g.fillText(String(kmh), 22, H - 22);
    const numW = g.measureText(String(kmh)).width;
    g.font = "15px sans-serif";
    g.fillText("km/h", 22 + numW + 8, H - 22);
    // Little map, bottom right: the route, the way so far, the car.
    const mw = 150;
    const mh = 100;
    const mx = W - mw - 12;
    const my = H - mh - 12;
    const key = `${d.start}:${d.pts.length}`;
    if (this.mapKey !== key) {
      this.mapKey = key;
      let x0 = Infinity;
      let x1 = -Infinity;
      let z0 = Infinity;
      let z1 = -Infinity;
      for (const [x, z] of d.pts) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        z0 = Math.min(z0, z);
        z1 = Math.max(z1, z);
      }
      const k = Math.min((mw - 16) / Math.max(50, x1 - x0), (mh - 16) / Math.max(50, z1 - z0));
      const cx = (x0 + x1) / 2;
      const cz = (z0 + z1) / 2;
      this.mapTo = (x, z) => [mx + mw / 2 + (x - cx) * k, my + mh / 2 - (z - cz) * k];
    }
    g.fillStyle = "rgba(10,18,28,0.7)";
    g.fillRect(mx, my, mw, mh);
    g.lineWidth = 2.5;
    g.lineJoin = "round";
    g.strokeStyle = "rgba(255,255,255,0.35)";
    g.beginPath();
    d.pts.forEach(([x, z], i) => {
      const [X, Y] = this.mapTo(x, z);
      if (i) g.lineTo(X, Y);
      else g.moveTo(X, Y);
    });
    g.stroke();
    const [cx, cy] = this.mapTo(this.pose.x, this.pose.z);
    g.fillStyle = "#ff4040";
    g.beginPath();
    g.arc(cx, cy, 5, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = "#fff";
    g.lineWidth = 1.5;
    g.stroke();
    if (rp.t > S.dur) {
      g.fillStyle = shade;
      g.fillRect(W / 2 - 90, H / 2 - 24, 180, 44);
      g.fillStyle = "#fff";
      g.font = "bold 22px sans-serif";
      const t = "Arrived";
      g.fillText(t, (W - g.measureText(t).width) / 2, H / 2 + 6);
    }
    tex.update(false);
  }
}

function stamp(ms) {
  const d = new Date(ms);
  const day = new Date().toDateString() === d.toDateString() ? "Today" : d.toLocaleDateString(undefined, { weekday: "long" });
  return `${day} ${d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}`;
}
