import { Color3, DynamicTexture, Engine, Matrix, MeshBuilder, PBRMaterial, Ray, Texture, Vector3, VertexBuffer } from "@babylonjs/core";
import { smoothstep } from "./noise.js";

// Indicators: the two orange arrow buttons at the top of the screen (or Q and
// E on a keyboard) flash the lamps at the four corners of your car, with a
// tick-tock, until you tap the button again or the steering wheel comes back
// to the middle after the turn, as in a real car.
//
// Each lamp is an amber glow laid on the car's own light units: at the outer
// end of each tail light and each headlight, snapped onto the body's surface
// (so it can't float off a rounded corner). The cockpit's dials show green
// arrows too (cabin.js reads `side` and `lit`).

const HALF = 0.36; // seconds on, then off
const TURNED = 0.35; // steering past this much (of full lock) counts as the turn...
const STRAIGHT = 0.1; // ...and back under this much ends it
const tmpN = new Vector3();
const tmpV = new Vector3();

export class Indicators {
  constructor(scene, audio, buttons) {
    this.scene = scene;
    this.audio = audio;
    this.buttons = buttons; // { left, right }: the HUD buttons
    this.side = null; // "left" | "right" | null
    this.time = 0;
    this.lit = false;
    this.turned = false;
    this.lamps = { left: [], right: [] };
    // An amber glow added over the lamp (unlit, so it can shine brighter than
    // the paint round it), soft at the edges like the brake lights.
    const m = new PBRMaterial("indicatorLamp", scene);
    m.unlit = true;
    m.albedoColor = new Color3(0, 0, 0);
    m.emissiveTexture = glowTexture(scene);
    m.opacityTexture = m.emissiveTexture;
    m.emissiveColor = new Color3(2.6, 1.05, 0.06);
    m.alphaMode = Engine.ALPHA_ADD;
    m.disableDepthWrite = true;
    m.backFaceCulling = false;
    m.zOffset = -2;
    this.mat = m;
    for (const side of ["left", "right"]) {
      buttons[side].addEventListener("pointerdown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.toggle(side);
      });
    }
    window.addEventListener("keydown", (e) => {
      if (e.repeat) return;
      if (e.code === "KeyQ") this.toggle("left");
      if (e.code === "KeyE") this.toggle("right");
    });
  }

  // Lamps for this car: front and back on each side.
  setCar(car) {
    for (const m of [...this.lamps.left, ...this.lamps.right]) m.dispose();
    this.lamps = { left: [], right: [] };
    const body = car.body;
    const bodyWorld = body.computeWorldMatrix(true);
    const inv = Matrix.Invert(bodyWorld);
    const parts = car.meshes.filter((m) => !/interior|glass|steering|wheel/i.test(m.name) && m.getTotalVertices());
    // The body's size, in its own space (the car faces +z; its right is +x).
    const min = new Vector3(Infinity, Infinity, Infinity);
    const max = new Vector3(-Infinity, -Infinity, -Infinity);
    for (const m of parts) {
      m.computeWorldMatrix(true);
      for (const v of m.getBoundingInfo().boundingBox.vectorsWorld) {
        const p = Vector3.TransformCoordinates(v, inv);
        min.minimizeInPlace(p);
        max.maximizeInPlace(p);
      }
    }
    if (!isFinite(min.x)) return;
    const height = max.y - min.y;
    // Where a line along z (from outside, toward the car) first meets the
    // body, at (x, y): -1 from behind, 1 from in front.
    const surface = (x, y, from) => {
      const start = Vector3.TransformCoordinates(new Vector3(x, y, from < 0 ? min.z - 1 : max.z + 1), bodyWorld);
      const dir = Vector3.TransformNormal(new Vector3(0, 0, -from), bodyWorld).normalize();
      const ray = new Ray(start, dir, max.z - min.z + 2);
      let best = null;
      for (const m of parts) {
        const hit = m.intersects(ray, false);
        if (hit?.hit && (!best || hit.distance < best.distance)) best = hit;
      }
      return best ? Vector3.TransformCoordinates(best.pickedPoint, inv).z : null;
    };
    const tails = tailUnits(car);
    const units = { back: tails.length === 2 ? tails : lampUnits(car, inv, -1, min, max), front: lampUnits(car, inv, 1, min, max) };
    for (const [side, sx] of [["left", -1], ["right", 1]]) {
      for (const [end, from] of [["front", 1], ["back", -1]]) {
        // The outer end of this side's light unit (or, failing that, just in
        // from the corner of the body, at lamp height).
        const u = units[end].find((l) => Math.sign(l.x) === sx);
        const w = u ? Math.min(0.18, Math.max(0.1, u.w * 0.5)) : 0.13;
        const h = u ? Math.min(0.1, Math.max(0.06, u.h * 0.9)) : 0.07;
        // (The whole glow, soft edge and all, stays inside the lamp's outer
        // end: past the side of the car it would seem to float.)
        const gw = w * 1.7 + 0.05;
        const gh = h * 1.8 + 0.05;
        const x = u ? sx * Math.max(Math.abs(u.x), Math.abs(u.x) + u.w / 2 - gw / 2) : sx * (Math.abs(sx > 0 ? max.x : min.x) - 0.1 - gw / 2);
        const y = u ? u.y : min.y + height * (end === "front" ? 0.45 : 0.55);
        const hit = surface(x, y, from);
        const z = hit ?? (u ? u.z : from > 0 ? max.z : min.z);
        // The glow: a little bigger than the lamp, just off its surface
        // (far enough out that a bulging lens doesn't hide half of it).
        const lamp = MeshBuilder.CreatePlane("indicator", { width: gw, height: gh }, this.scene);
        lamp.material = this.mat;
        lamp.parent = body;
        lamp.position.set(x, y, z + from * 0.035);
        lamp.isPickable = false;
        lamp.alphaIndex = 3;
        lamp.metadata = { facing: new Vector3(0, 0, from) };
        lamp.setEnabled(false);
        this.lamps[side].push(lamp);
      }
    }
    this._show();
  }

  toggle(side) {
    this.set(this.side === side ? null : side);
  }

  set(side) {
    this.side = side;
    this.time = 0;
    this.lit = !!side;
    this.turned = false;
    if (side) this._tick();
    this._show();
  }

  // `steer`: the steering wheel, -1 (full left) to 1 (full right). `driving`:
  // false on foot or watching a show (the indicators go off).
  update(dt, steer, driving) {
    if (!driving) {
      if (this.side) this.set(null);
      return;
    }
    if (!this.side) return;
    if (this.lit) this._face();
    this.time += dt;
    if (this.time >= HALF) {
      this.time -= HALF;
      this.lit = !this.lit;
      this._tick();
      this._show();
    }
    // Cancelled by the wheel coming back after the turn.
    const into = this.side === "left" ? -steer : steer;
    if (into > TURNED) this.turned = true;
    else if (this.turned && Math.abs(steer) < STRAIGHT) this.set(null);
  }

  // A lamp fades as you see it more from the side, as a real one does (and
  // so the glow never shows round a corner of the body, off the car).
  _face() {
    const cam = this.scene.activeCamera;
    if (!cam) return;
    for (const m of this.lamps[this.side]) {
      const w = m.computeWorldMatrix(true);
      const n = Vector3.TransformNormalToRef(m.metadata.facing, w, tmpN).normalize();
      const to = cam.globalPosition.subtractToRef(w.getTranslation(), tmpV).normalize();
      m.visibility = smoothstep(0.5, 0.8, Vector3.Dot(n, to));
    }
  }

  _tick() {
    const a = this.audio;
    if (!a.ctx) return;
    a._burst("bandpass", this.lit ? 2600 : 1900, 0.22, 0.025);
  }

  _show() {
    for (const side of ["left", "right"]) {
      const on = this.side === side;
      for (const m of this.lamps[side]) m.setEnabled(on && this.lit);
      if (on && this.lit) this._face();
      this.buttons[side].classList.toggle("on", on);
      this.buttons[side].classList.toggle("lit", on && this.lit);
    }
  }
}

// The car's light units facing one way (1 forward, -1 back), in its body's
// space: one per side, from the lamp materials (the downloaded cars draw
// their lamps on an "optic" picture; the concept car names them). Only the
// outer part of each counts, below the waist of the car and toward that end
// (not a roof light bar, a high brake light or a badge).
function lampUnits(car, inv, facing, min, max) {
  const test = facing > 0 ? /optic|^headlight$/i : /optic|^brakelight$|^taillight$/i;
  const waist = min.y + (max.y - min.y) * 0.62;
  const end = (facing > 0 ? max.z : min.z) * 0.5;
  const pts = { [-1]: [], [1]: [] };
  const p = new Vector3();
  const n = new Vector3();
  for (const m of car.meshes) {
    if (!test.test(m.material?.name ?? "")) continue;
    const pos = m.getVerticesData(VertexBuffer.PositionKind);
    const nor = m.getVerticesData(VertexBuffer.NormalKind);
    if (!pos || !nor) continue;
    const toBody = m.computeWorldMatrix(true).multiply(inv);
    for (let i = 0; i < pos.length; i += 3) {
      Vector3.TransformCoordinatesFromFloatsToRef(pos[i], pos[i + 1], pos[i + 2], toBody, p);
      Vector3.TransformNormalFromFloatsToRef(nor[i], nor[i + 1], nor[i + 2], toBody, n);
      if (n.z * facing < 0.4 * n.length() || p.z * facing < end * facing || p.y > waist || Math.abs(p.x) < 0.25) continue;
      pts[Math.sign(p.x)].push([p.x, p.y, p.z]);
    }
  }
  const units = [];
  for (const k of [-1, 1]) {
    const list = pts[k];
    if (list.length < 3) continue;
    // The outer 30 cm of what's on this side.
    const outer = Math.max(...list.map((q) => Math.abs(q[0])));
    const near = list.filter((q) => Math.abs(q[0]) > outer - 0.3);
    const ys = near.map((q) => q[1]).sort((a, b) => a - b);
    const xs = near.map((q) => Math.abs(q[0]));
    const inner = Math.min(...xs);
    const zs = near.map((q) => q[2]);
    units.push({
      x: (k * (inner + outer)) / 2,
      y: ys[ys.length >> 1],
      z: facing > 0 ? Math.max(...zs) : Math.min(...zs),
      w: outer - inner,
      h: ys[Math.floor(ys.length * 0.9)] - ys[Math.floor(ys.length * 0.1)],
    });
  }
  return units;
}

// The tail lamps the brake lights use (carFx.js: found by their red), as
// light units: the biggest on each side (not a small reflector).
function tailUnits(car) {
  const units = [];
  for (const k of [-1, 1]) {
    const side = (car.tailLamps ?? []).filter((l) => Math.sign(l.x) === k && Math.abs(l.x) > 0.25);
    if (!side.length) continue;
    const l = side.reduce((a, b) => (b.w * b.h > a.w * a.h ? b : a));
    // (Those are padded for the glow round them: the lamp itself.)
    units.push({ x: l.x, y: l.y, z: l.z, w: Math.max(0.06, (l.w - 0.1) / 1.25), h: Math.max(0.04, (l.h - 0.1) / 1.25) });
  }
  return units;
}

// A soft-edged rounded oblong: white, the softness in the alpha.
function glowTexture(scene) {
  const W = 64;
  const H = 32;
  const t = new DynamicTexture("indicatorGlow", { width: W, height: H }, scene, true, Texture.TRILINEAR_SAMPLINGMODE);
  const c = t.getContext();
  const img = c.createImageData(W, H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const dx = Math.abs((x + 0.5) / W - 0.5) * 2;
      const dy = Math.abs((y + 0.5) / H - 0.5) * 2;
      const d = Math.pow(dx ** 4 + dy ** 4, 0.25);
      const a = Math.pow(1 - smoothstep(0.4, 1, d), 1.6);
      const o = (y * W + x) * 4;
      img.data[o] = img.data[o + 1] = img.data[o + 2] = 255;
      img.data[o + 3] = Math.round(a * 255);
    }
  }
  c.putImageData(img, 0, 0);
  t.update(false);
  t.wrapU = t.wrapV = Texture.CLAMP_ADDRESSMODE;
  return t;
}
