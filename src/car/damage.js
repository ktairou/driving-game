import { Vector3, Matrix, ParticleSystem, DynamicTexture, Color4 } from "@babylonjs/core";
import { clamp, lerp } from "../noise.js";
import { report } from "../report.js";
import { Dents, MAX_DENTS, MAX_DENT } from "./dents.js";

// Crash damage you can see: panels dent where you hit, sparks fly when metal
// hits or scrapes, and after a big enough knock the engine starts to smoke.
// The reset button or a trip to the garage puts it all right again.

// Outside parts of your car that can be bent.
const DENTABLE = /^car_(Paint|Panel|material2|Headlight|Brakelight|Signallight|Mirror|Glass|Mechanical|License|Trims)/;
const DENT_FROM = 4; // m/s (about 15 km/h) into something before it dents at all
const NORMAL_TILT = 1.6; // exaggerates how much a dent catches the light
const AT = new Vector3();
const WAY = new Vector3();

function dotTexture(scene, name, stops) {
  const size = 64;
  const t = new DynamicTexture(name, { width: size, height: size }, scene, false);
  const c = t.getContext();
  const g = c.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [at, colour] of stops) g.addColorStop(at, colour);
  c.fillStyle = g;
  c.fillRect(0, 0, size, size);
  t.update();
  t.hasAlpha = true;
  return t;
}

export class CarDamage {
  constructor(scene, car) {
    this.damage = 0; // 0 = like new, 1 = badly smashed
    this._sparkTimer = 0;
    this.setCar(car);

    // Sparks: short-lived bright streaks that fall with gravity.
    const sparks = new ParticleSystem("sparks", 400, scene);
    sparks.particleTexture = dotTexture(scene, "sparkDot", [[0, "rgba(255,255,255,1)"], [0.35, "rgba(255,230,180,0.9)"], [1, "rgba(255,160,60,0)"]]);
    sparks.blendMode = ParticleSystem.BLENDMODE_ADD;
    sparks.billboardMode = ParticleSystem.BILLBOARDMODE_STRETCHED;
    sparks.color1 = new Color4(1, 0.9, 0.55, 1);
    sparks.color2 = new Color4(1, 0.6, 0.2, 1);
    sparks.colorDead = new Color4(0.5, 0.12, 0, 0);
    sparks.minSize = 0.03;
    sparks.maxSize = 0.07;
    sparks.minScaleY = 3;
    sparks.maxScaleY = 6;
    sparks.minLifeTime = 0.15;
    sparks.maxLifeTime = 0.55;
    sparks.minEmitPower = 2.5;
    sparks.maxEmitPower = 8;
    sparks.gravity = new Vector3(0, -9.81, 0);
    sparks.emitRate = 0;
    sparks.manualEmitCount = 0;
    sparks.emitter = new Vector3();
    this.sparkDir = sparks.createPointEmitter(new Vector3(-1, 0.2, -1), new Vector3(1, 1.2, 1));
    sparks.start();
    this.sparks = sparks;

    // Smoke from under the bonnet once the car is badly hurt.
    const smoke = new ParticleSystem("engineSmoke", 220, scene);
    smoke.particleTexture = dotTexture(scene, "smokePuff", [[0, "rgba(255,255,255,0.8)"], [0.5, "rgba(255,255,255,0.35)"], [1, "rgba(255,255,255,0)"]]);
    smoke.blendMode = ParticleSystem.BLENDMODE_STANDARD;
    smoke.minLifeTime = 1.2;
    smoke.maxLifeTime = 2.6;
    smoke.minSize = 0.35;
    smoke.maxSize = 0.7;
    smoke.addSizeGradient(0, 0.4, 0.6);
    smoke.addSizeGradient(1, 1.8, 2.6);
    smoke.minEmitPower = 0.5;
    smoke.maxEmitPower = 1.2;
    smoke.minAngularSpeed = -0.6;
    smoke.maxAngularSpeed = 0.6;
    smoke.gravity = new Vector3(0, 0.7, 0);
    smoke.emitRate = 0;
    smoke.emitter = new Vector3();
    smoke.createPointEmitter(new Vector3(-0.35, 1, -0.35), new Vector3(0.35, 1.6, 0.35));
    smoke.start();
    this.smoke = smoke;
  }

  // Use this car (after swapping to another one): its bendable panels, like new.
  setCar(car) {
    this.car = car;
    this.damage = 0;
    if (this.smoke) this.smoke.emitRate = 0;
    // Dents are kept in car-body space, and handed to the paint in each
    // part's own space (dents.js).
    const toBody = Matrix.Invert(car.body.computeWorldMatrix(true));
    this.dents = [];
    this.shapes = new Map();
    const paints = new Set();
    this.parts = car.meshes
      .filter((m) => DENTABLE.test(m.name))
      .map((mesh) => {
        const toLocal = Matrix.Invert(mesh.computeWorldMatrix(true).multiply(toBody));
        const bb = mesh.getBoundingInfo().boundingBox;
        const part = { mesh, toLocal, min: bb.minimum.clone(), max: bb.maximum.clone(), at: new Float32Array(MAX_DENTS * 4), push: new Float32Array(MAX_DENTS * 4), bent: false };
        this.shapes.set(mesh.geometry, part);
        for (const m of mesh.material?.subMaterials ?? [mesh.material]) if (m) paints.add(m);
        return part;
      });
    for (const m of paints) if (!m.pluginManager?.getPlugin("Dents")) new Dents(m, this.shapes);
  }

  // Called by the car for each real knock. `hit` is in world space plus the
  // car's own space (x right, z forward); `speed` is how fast it went in.
  hit(hit) {
    const { speed } = hit;
    if (speed > 3.5) this._spray(hit, clamp(speed * 5, 12, 140));
    if (speed < DENT_FROM) return;
    // (A knock with a missing number in it would bend every panel out of
    // existence: noted for the problem report and left alone.)
    if (![hit.lx, hit.lz, hit.nlx, hit.nlz, speed].every(Number.isFinite)) {
      report.add("error", `A bump with a bad number in it: ${JSON.stringify({ lx: hit.lx, lz: hit.lz, nlx: hit.nlx, nlz: hit.nlz, speed })}`);
      return;
    }
    this.damage = Math.min(1, this.damage + (speed / 24) ** 2);
    const dented = this._dent(hit.lx, 0.55, hit.lz, hit.nlx, hit.nlz, speed);
    report.add("info", `Bump at ${Math.round(speed * 2.237)} mph: ${dented.length ? `dented ${dented.join(", ")}` : "no dent"}`);
  }

  _spray(at, count) {
    this.sparks.emitter.set(at.x, at.y, at.z);
    // Mostly away from what was hit, sideways along it, and up.
    const tx = -at.nz;
    const tz = at.nx;
    this.sparkDir.direction1.set(at.nx * 0.2 - tx, 0.15, at.nz * 0.2 - tz);
    this.sparkDir.direction2.set(at.nx * 1.1 + tx, 1.3, at.nz * 1.1 + tz);
    this.sparks.manualEmitCount = Math.max(0, this.sparks.manualEmitCount) + Math.round(count);
  }

  // Pushes the panels in around (px, py, pz), along (dx, 0, dz), in car-body space.
  // Returns the names of the parts it reaches.
  _dent(px, py, pz, dx, dz, speed) {
    const depth = clamp((speed - DENT_FROM) * 0.004, 0, 0.045);
    const R = clamp(0.35 + speed * 0.025, 0.35, 0.85);
    const l = Math.hypot(dx, dz) || 1;
    const d = { x: px, y: py, z: pz, dx: dx / l, dz: dz / l, R, depth };
    // Much the same place again: that dent gets deeper. Otherwise a new one,
    // in place of the shallowest if the car is covered in them.
    const same = this.dents.find((o) => Math.hypot(o.x - d.x, o.z - d.z) < 0.35 * Math.max(o.R, R) && o.dx * d.dx + o.dz * d.dz > 0.8);
    if (same) {
      same.depth = Math.min(MAX_DENT, same.depth + depth);
      same.R = Math.max(same.R, R);
    } else {
      if (this.dents.length >= MAX_DENTS) this.dents.splice(this.dents.indexOf(this.dents.reduce((a, b) => (b.depth < a.depth ? b : a))), 1);
      this.dents.push(d);
    }
    for (const part of this.parts) this._show(part);
    return this.parts.filter((part) => this._reaches(part, same ?? d)).map((part) => part.mesh.name.replace(/^car_/, ""));
  }

  _reaches(part, d) {
    const { min, max } = part;
    const p = Vector3.TransformCoordinatesFromFloatsToRef(d.x, d.y, d.z, part.toLocal, AT);
    return p.x > min.x - d.R && p.x < max.x + d.R && p.y > min.y - d.R && p.y < max.y + d.R && p.z > min.z - d.R && p.z < max.z + d.R;
  }

  // The dents that reach this part, in its own space.
  _show(part) {
    const { at, push, toLocal } = part;
    at.fill(0);
    push.fill(0);
    let n = 0;
    for (const d of this.dents) {
      if (!this._reaches(part, d)) continue;
      const p = Vector3.TransformCoordinatesFromFloatsToRef(d.x, d.y, d.z, toLocal, AT);
      const v = Vector3.TransformNormalFromFloatsToRef(d.dx, 0, d.dz, toLocal, WAY);
      v.normalize();
      at.set([p.x, p.y, p.z, d.R], n * 4);
      push.set([v.x * d.depth, v.y * d.depth, v.z * d.depth, ((4 * d.depth) / (d.R * d.R)) * NORMAL_TILT], n * 4);
      n++;
    }
    part.bent = n > 0;
  }

  // Good as new.
  repair() {
    this.dents.length = 0;
    for (const part of this.parts) this._show(part);
    this.damage = 0;
    this.smoke.emitRate = 0;
  }

  // `night` 0..1 dims the smoke so it doesn't glow in the dark.
  update(dt, vehicle, night) {
    // Sparks keep coming while you grind along a wall.
    this._sparkTimer -= dt;
    if (vehicle.scrape > 0.08 && vehicle.scrapeAt && this._sparkTimer <= 0) {
      this._sparkTimer = 0.05;
      this._spray(vehicle.scrapeAt, 4 + vehicle.scrape * 22);
    }
    // Engine smoke, thicker the worse the damage, from just behind the bonnet.
    const heavy = clamp((this.damage - 0.4) / 0.6, 0, 1);
    this.smoke.emitRate = this.damage > 0.4 ? lerp(5, 34, heavy) : 0;
    if (this.smoke.emitRate > 0) {
      const root = this.car.root;
      const front = vehicle.a * 0.7;
      this.smoke.emitter.set(root.position.x + Math.sin(vehicle.heading) * front, root.position.y + 0.95, root.position.z + Math.cos(vehicle.heading) * front);
      const grey = lerp(0.42, 0.22, heavy) * lerp(1, 0.18, night);
      this.smoke.color1.set(grey, grey, grey, 0.55);
      this.smoke.color2.set(grey * 1.15, grey * 1.15, grey * 1.15, 0.4);
      this.smoke.colorDead.set(grey * 1.3, grey * 1.3, grey * 1.3, 0);
    }
  }
}
