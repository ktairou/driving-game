import { Color3, MeshBuilder, StandardMaterial, Vector3, Matrix } from "@babylonjs/core";

// Indicators: the two orange arrow buttons at the top of the screen (or Q and
// E on a keyboard) flash the lamps at the four corners of your car, with a
// tick-tock, until you tap the button again or the steering wheel comes back
// to the middle after the turn, as in a real car.

const HALF = 0.36; // seconds on, then off
const TURNED = 0.35; // steering past this much (of full lock) counts as the turn...
const STRAIGHT = 0.1; // ...and back under this much ends it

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
    this.mat = new StandardMaterial("indicatorLamp", scene);
    this.mat.disableLighting = true;
    this.mat.emissiveColor = new Color3(1, 0.55, 0.05);
    this.mat.freeze();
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

  // A lamp at each corner of the car, about a third of the way up its body.
  setCar(car) {
    for (const m of [...this.lamps.left, ...this.lamps.right]) m.dispose();
    this.lamps = { left: [], right: [] };
    car.body.computeWorldMatrix(true);
    const inv = Matrix.Invert(car.body.getWorldMatrix());
    const min = new Vector3(Infinity, Infinity, Infinity);
    const max = new Vector3(-Infinity, -Infinity, -Infinity);
    for (const m of car.meshes) {
      if (/interior|glass|steering/i.test(m.name) || !m.getTotalVertices()) continue;
      m.computeWorldMatrix(true);
      for (const v of m.getBoundingInfo().boundingBox.vectorsWorld) {
        const p = Vector3.TransformCoordinates(v, inv);
        min.minimizeInPlace(p);
        max.maximizeInPlace(p);
      }
    }
    if (!isFinite(min.x)) return;
    const y = min.y + (max.y - min.y) * 0.4;
    const r = Math.min(0.06, (max.x - min.x) * 0.03);
    // (The car faces +z, so its right is +x. Tucked into the corners of the body.)
    for (const [side, x] of [["left", min.x + 0.2], ["right", max.x - 0.2]]) {
      for (const z of [max.z - 0.12, min.z + 0.12]) {
        const lamp = MeshBuilder.CreateSphere("indicator", { diameter: r * 2, segments: 4 }, this.scene);
        lamp.material = this.mat;
        lamp.parent = car.body;
        lamp.position.set(x, y, z);
        lamp.isPickable = false;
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

  _tick() {
    const a = this.audio;
    if (!a.ctx) return;
    a._burst("bandpass", this.lit ? 2600 : 1900, 0.22, 0.025);
  }

  _show() {
    for (const side of ["left", "right"]) {
      const on = this.side === side;
      for (const m of this.lamps[side]) m.setEnabled(on && this.lit);
      this.buttons[side].classList.toggle("on", on);
      this.buttons[side].classList.toggle("lit", on && this.lit);
    }
  }
}
