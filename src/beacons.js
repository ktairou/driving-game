import { DynamicTexture, Engine, Mesh, MeshBuilder, StandardMaterial, VertexBuffer } from "@babylonjs/core";

// Blue flashing lights on the roof of an emergency vehicle drawn by the
// traffic (traffic.js), and its siren. One set of lights per vehicle: two
// glows, left and right, that flash in turn, and a wash of blue on the road
// round it after dark.
export class Beacons {
  // siren(level 0..1, pan -1..1): how loud the nearest one is (audio.js).
  constructor(scene, siren) {
    this.scene = scene;
    this.siren = siren;
    this.sets = [];
    this.clock = 0;
  }

  _materials() {
    const t = new DynamicTexture("beaconGlow", { width: 64, height: 64 }, this.scene, true);
    const c = t.getContext();
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "#ffffff");
    g.addColorStop(0.16, "#b9d4ff");
    g.addColorStop(0.36, "#2f6dff");
    g.addColorStop(1, "#000000");
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 64);
    t.update();
    const make = (name, level, strength) => {
      const m = new StandardMaterial(name, this.scene);
      m.emissiveTexture = t;
      m.disableLighting = true;
      m.alphaMode = Engine.ALPHA_ADD;
      m.alpha = strength; // (below 1, so it's blended)
      m.disableDepthWrite = true;
      m.backFaceCulling = false;
      m.zOffset = level;
      m.fogEnabled = false;
      return m;
    };
    this.glow = make("beacon", -2, 0.999);
    this.wash = make("beaconWash", -6, 0.5);
  }

  // `car`: as the traffic keeps it. Lights where its light bar is.
  add(car) {
    if (!this.glow) this._materials();
    const { y, z, half } = this._bar(car.type);
    const glows = [-1, 1].map((side) => {
      const m = MeshBuilder.CreatePlane("beacon", { size: 1.5 }, this.scene);
      m.billboardMode = Mesh.BILLBOARDMODE_ALL;
      m.material = this.glow;
      m.isPickable = false;
      m.metadata = { side: side * half, y, z };
      return m;
    });
    const wash = MeshBuilder.CreateGround("beaconWash", { width: 15, height: 15 }, this.scene);
    wash.material = this.wash;
    wash.isPickable = false;
    this.sets.push({ car, glows, wash, on: true });
  }

  remove(car) {
    const set = this.sets.find((s) => s.car === car);
    if (!set) return;
    this.sets = this.sets.filter((s) => s !== set);
    for (const m of [...set.glows, set.wash]) m.dispose();
    if (!this.sets.length) this.siren(0, 0);
  }

  // `quiet`: lights only (parked at the scene).
  hush(car, quiet = true) {
    const set = this.sets.find((s) => s.car === car);
    if (set) set.quiet = quiet;
  }

  // The top of the vehicle: how high, how far along, how far apart.
  _bar(type) {
    if (type.beacon) return type.beacon;
    const pos = type.mesh.getVerticesData(VertexBuffer.PositionKind);
    let top = -Infinity;
    for (let i = 1; i < pos.length; i += 3) top = Math.max(top, pos[i]);
    let n = 0;
    let z = 0;
    for (let i = 0; i < pos.length; i += 3) {
      if (pos[i + 1] < top - 0.12 || pos[i + 2] < 0) continue;
      z += pos[i + 2];
      n++;
    }
    return (type.beacon = { y: top + 0.05, z: n ? z / n : type.length * 0.3, half: type.halfWidth * 0.55 });
  }

  update(dt, night, cam) {
    if (!this.sets.length) return;
    this.clock += dt;
    let loud = 0;
    let pan = 0;
    for (const { car, glows, wash, quiet } of this.sets) {
      const s = Math.sin(car.yaw);
      const c = Math.cos(car.yaw);
      // (A quick double flash each side in turn.)
      const t = (this.clock * 1.9 + (car.yaw % 1)) % 1;
      const lit = (half) => {
        const k = (t + half) % 1;
        return k < 0.12 || (k > 0.2 && k < 0.32);
      };
      glows.forEach((m, i) => {
        const { side, y, z } = m.metadata;
        m.position.set(car.x + c * side + s * z, car.y + y, car.z - s * side + c * z);
        m.setEnabled(lit(i * 0.5));
      });
      wash.position.set(car.x + s * 2, car.y + 0.12, car.z + c * 2);
      wash.setEnabled(night > 0.3 && (lit(0) || lit(0.5)));
      if (quiet || !cam) continue;
      const dx = car.x - cam.globalPosition.x;
      const dz = car.z - cam.globalPosition.z;
      const d = Math.hypot(dx, dz);
      const l = 1 / (1 + (d / 26) ** 2);
      if (l > loud) {
        loud = l;
        const r = cam.getWorldMatrix().m; // (its right: the first row)
        pan = (dx * r[0] + dz * r[2]) / Math.max(d, 6);
      }
    }
    this.siren(loud, pan * 0.7);
  }
}
