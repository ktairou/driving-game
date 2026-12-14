import { Color4, ParticleSystem, Vector3 } from "@babylonjs/core";
import { clamp, lerp } from "./noise.js";
import { VOLCANO } from "./world/layout.js";

// Caught by a volcano (world/volcanoes.js): the lava has reached you, or a
// flying rock has hit you, and you're stuck. Call for help, and a fire engine
// and an ambulance come along the volcano's road with their blue lights on.
// The fire engine sprays the lava in its way, and the lava round you, till
// it's cold black rock; the ambulance crew get you out; and you're put down
// safe by the main road, your car mended, with them there to wave you off:
//   free -> stuck -> loading -> coming -> spraying -> helping -> (fade) -> safe -> free
//
// Both are drawn by the traffic (`rescue: true`: it leaves them alone) and
// moved from here along a path worked out once: the road, then straight over
// the ground to you.

const STEP = 2; // metres between the path's points (as the roads' samples)
const FROM = 130; // samples back along the road they set off from (260 m)
const TOP = 21; // m/s
const SHORT = 11.5; // metres from you the fire engine stops
const BETWEEN = 11; // ...and the ambulance behind it
const SPRAY = 5.5; // seconds spraying the lava round you
const HELP = 4; // seconds getting you out
const NUDGE = 14; // stuck this long without calling: you're told how
const KINDS = ["firetruck", "ambulance"];

export class VolcanoRescue {
  // hooks: { kinds: { load(id), release(ids) }, toast(text), safe(v, then) (fade,
  //   put you down by the road, then call then()), spray(0..1) the sound of the water }
  constructor({ scene, world, traffic, beacons, volcanoes, hooks }) {
    Object.assign(this, { scene, world, traffic, beacons, volcanoes, hooks });
    this.state = "free";
    this.crew = []; // [{ car, d: how far along the path, speed, end }]
    this.at = { x: 0, y: 0, z: 0 }; // where you're stuck
    this.t = 0;
    this._look = new Vector3();
    this._buildUi();
  }

  // You can't go anywhere.
  get holding() {
    return this.state !== "free" && this.state !== "safe";
  }

  get active() {
    return this.state !== "free";
  }

  // While help comes you look along the road at it coming; then you watch it
  // work from the side, the volcano behind.
  get filming() {
    return this.crew.length > 0 && this.state !== "safe";
  }

  film(cam) {
    const { x, y, z } = this.at;
    const c = this.crew[0].car;
    const [ox, oz] = [x - this.v.x, z - this.v.z];
    const o = Math.hypot(ox, oz) || 1;
    const far = Math.hypot(c.x - x, c.z - z) || 1;
    const coming = far > 34;
    // (From the side: looking between you and the fire engine.)
    const t = coming ? 20 / far : Math.min(0.5, 7 / far);
    const mid = [lerp(x, c.x, t), lerp(z, c.z, t)];
    const cx = coming ? x + ((x - c.x) / far) * 9 + (ox / o) * 3 : mid[0] + (ox / o) * 19;
    const cz = coming ? z + ((z - c.z) / far) * 9 + (oz / o) * 3 : mid[1] + (oz / o) * 19;
    cam.minZ = 0.1;
    cam.fov = 0.95;
    cam.upVector.set(0, 1, 0);
    cam.position.set(cx, Math.max(y + (coming ? 4 : 6), this.world.getHeight(cx, cz) + 3), cz);
    this._look.set(mid[0], y + 1.6, mid[1]);
    cam.setTarget(this._look);
  }

  // --- On screen ---------------------------------------------------------------

  _buildUi() {
    const box = (this.box = document.createElement("div"));
    box.className = "rescue";
    box.hidden = true;
    box.innerHTML = `<span class="rescue-text"></span><button class="rescue-call">Call for help</button>`;
    document.getElementById("hud").appendChild(box);
    this.textEl = box.querySelector(".rescue-text");
    this.button = box.querySelector(".rescue-call");
    this.button.addEventListener("click", () => this.call());
    this.shown = "";
  }

  // Called every frame; only touches the page when the words change.
  hud() {
    const s = this.state;
    let text = "";
    if (s === "stuck") text = this.how === "rock" ? "Hit by a flying rock!" : "Stuck in the lava!";
    else if (s === "loading") text = "Calling for help…";
    else if (s === "coming") {
      const f = this.crew[0];
      text = `Help is on the way · ${Math.max(0, Math.round((f.end - f.d) / 10) * 10)} m`;
    } else if (s === "spraying") text = "Spraying the lava with water…";
    else if (s === "helping") text = "Getting you out…";
    if (text === this.shown) return;
    this.shown = text;
    this.box.hidden = !text;
    this.button.hidden = s !== "stuck";
    this.box.classList.toggle("asking", s === "stuck");
    this.textEl.textContent = text;
  }

  // --- Caught, calling, and called off --------------------------------------------

  // `you`: where you are. `how`: "lava" or "rock".
  caught(v, how, you) {
    if (this.holding) return;
    this._sendHome();
    Object.assign(this, { state: "stuck", how, v, t: 0, nudged: false });
    Object.assign(this.at, you);
    this.hooks.toast(how === "rock" ? "Ouch! A flying rock hit you. Call for help!" : "The lava has got you! Call for help!");
  }

  async call() {
    if (this.state !== "stuck") return;
    this.state = "loading";
    const token = (this.token = {});
    const { kinds } = this.hooks;
    this.mine = KINDS.filter((k) => !this.traffic.type(k)); // (loaded just for this)
    const got = [];
    for (const k of KINDS) got.push(await kinds.load(k));
    if (this.token !== token) {
      if (!this.active) kinds.release(this.mine);
      return;
    }
    this._plan();
    const total = this.path.length * STEP;
    got.forEach((id, i) => {
      const type = this.traffic.type(id);
      const car = { moving: true, rescue: true, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, speed: 0, stopTimer: 0, brakeHold: 0, type, colour: [1, 1, 1] };
      this.traffic.cars.push(car);
      const one = { car, d: 26 - i * 18, speed: 14, end: Math.max(30, total - SHORT) - i * BETWEEN };
      this.crew.push(one);
      this._put(one);
      this.beacons.add(car);
    });
    this.lead = 0;
    this.state = "coming";
    this.t = 0;
    this.honk = 0;
  }

  // Out of it some other way (put back on the road, another lesson or race...).
  cancel() {
    if (!this.active) return;
    this.token = null;
    this.state = "free";
    this._water(0);
    this._sendHome();
  }

  _sendHome() {
    for (const { car } of this.crew) {
      this.beacons.remove(car);
      this.traffic.remove(car);
    }
    if (this.crew.length) this.hooks.kinds.release(this.mine);
    this.crew = [];
  }

  // The way to you: along the volcano's road, then over the ground. They stop where it gets too steep.
  _plan() {
    const road = this.v.road_;
    const { x, z } = this.at;
    let near = 0;
    let bd = Infinity;
    road.points.forEach(([px, pz], i) => {
      const d = Math.hypot(px - x, pz - z);
      if (d < bd) {
        bd = d;
        near = i;
      }
    });
    near = clamp(near, 8, road.count - 9);
    // Which way along it they drive: from the nearer end, if that's far enough
    // off for a run-up.
    const enough = FROM / 2;
    const dir = near < enough ? -1 : near > road.count - enough ? 1 : near < road.count / 2 ? 1 : -1;
    const path = [];
    for (let i = clamp(near - dir * FROM, 3, road.count - 4); i !== near; i += dir) path.push([...road.points[i]]);
    this.corner = path.length;
    const [cx, cz] = road.points[near];
    const n = Math.floor(bd / STEP);
    for (let k = 0; k <= n; k++) {
      const t = n ? k / n : 0;
      const [px, pz] = [lerp(cx, x, t), lerp(cz, z, t)];
      if (Math.hypot(px - this.v.x, pz - this.v.z) < VOLCANO.cone + 4 && k * STEP < bd - SHORT) break;
      path.push([px, pz]);
    }
    this.path = path;
  }

  // A point of the path, `d` metres along.
  _point(d) {
    const p = this.path;
    const s = clamp(d / STEP, 0, p.length - 1.001);
    const i = Math.floor(s);
    const t = s - i;
    return [lerp(p[i][0], p[i + 1][0], t), lerp(p[i][1], p[i + 1][1], t)];
  }

  // Where the traffic draws one of them: on the ground (or on top of the
  // lava that's cooled there), turned along the way it's going.
  _put(one) {
    const { car } = one;
    const half = car.type.length * 0.38;
    const [fx, fz] = this._point(one.d + half);
    const [bx, bz] = this._point(one.d - half);
    const up = (x, z) => this.world.surfaceHeight(x, z) + (this.volcanoes.reachedAt(x, z) ? 0.45 : 0);
    const front = up(fx, fz);
    const back = up(bx, bz);
    const l = Math.hypot(fx - bx, fz - bz);
    Object.assign(car, { x: (fx + bx) / 2, z: (fz + bz) / 2, y: (front + back) / 2 + 0.04, speed: one.speed });
    if (l > 1) Object.assign(car, { yaw: Math.atan2(fx - bx, fz - bz), pitch: -Math.atan2(front - back, l) });
  }

  // --- Every frame -------------------------------------------------------------

  // `you`: where you are now.
  update(dt, you) {
    if (this.state === "free") return;
    this.t += dt;
    // (You've been moved away: a race, a lesson, put back on the road.)
    if (this.holding && Math.hypot(you.x - this.at.x, you.z - this.at.z) > 30) {
      this.cancel();
      return;
    }
    if (this.state === "stuck") {
      if (this.t > NUDGE && !this.nudged) {
        this.nudged = true;
        this.hooks.toast("Tap Call for help. The fire crew will come and save you");
      }
    } else if (this.state === "coming" || this.state === "spraying" || this.state === "helping") this._work(dt);
    else if (this.state === "leaving") {
      // (The screen was busy going dark for something else: again.)
      if (this.t > HELP + 3) {
        this.t = HELP;
        this.hooks.safe(this.v, () => this._safe());
      }
    } else if (this.state === "safe") {
      // Off duty once you've driven away.
      const c = this.crew[0]?.car;
      if (!c || Math.hypot(you.x - c.x, you.z - c.z) > 130) {
        this._sendHome();
        this.state = "free";
      }
    }
  }

  _work(dt) {
    const [fire] = this.crew;
    for (const one of this.crew) {
      const left = one.end - one.d;
      const want = Math.min(TOP, Math.sqrt(2 * 4.5 * Math.max(0, left)));
      one.speed += clamp(want - one.speed, -9 * dt, 5 * dt);
      if (left < 0.15) one.speed = 0;
      one.d += one.speed * dt;
      one.car.brakeHold = want < one.speed - 0.2 || one.speed < 0.3 ? 0.4 : 0;
      this._put(one);
    }
    // (Anyone on the road pulls over for them.)
    if (this.state === "coming" && (this.honk -= dt) < 0) {
      this.honk = 1.2;
      this.traffic.honk(fire.car.x, fire.car.z, fire.car.yaw);
    }
    const total = (this.path.length - 1) * STEP;
    const arrived = this.crew.every((one) => one.end - one.d < 0.4);
    if (this.state === "coming") {
      // Cooling the lava in its way, 20 m ahead.
      this.lead = Math.min(total, fire.d + fire.car.type.length / 2 + 14);
      const [x, z] = this._point(this.lead);
      const wet = this.volcanoes.reachedAt(x, z);
      this._cool(8);
      this._water(wet ? 1 : 0, x, z);
      if (arrived) {
        this.state = "spraying";
        this.t = 0;
        for (const { car } of this.crew) this.beacons.hush(car);
        // (A rock hit you, and no lava's near: there's nothing to spray.)
        if (this.how === "rock" && !this.volcanoes.reachedAt(this.at.x, this.at.z)) this.state = "helping";
      }
    } else if (this.state === "spraying") {
      this.lead = total;
      this._cool(8, lerp(4, 13, clamp(this.t / SPRAY, 0, 1)));
      const a = this.t * 2.4;
      this._water(1, this.at.x + Math.cos(a) * 3, this.at.z + Math.sin(a) * 3);
      if (this.t > SPRAY) {
        this.state = "helping";
        this.t = 0;
      }
    } else {
      this._water(0);
      if (this.t > HELP) {
        this.state = "leaving"; // (still held, till the screen has gone dark)
        this.hooks.safe(this.v, () => this._safe());
      }
    }
  }

  // Put down by the main road, with the two of them parked across the road.
  _safe() {
    if (this.state !== "leaving") return;
    this.state = "safe";
    const road = this.v.road_;
    const side = this.v.def.drive === "left" ? -1 : 1;
    [15, 9].forEach((i, k) => {
      const one = this.crew[k];
      if (!one) return;
      const [x, z] = road.points[i];
      const [tx, tz] = road.tangents[i];
      const px = x + tz * 3.2 * side;
      const pz = z - tx * 3.2 * side;
      Object.assign(one.car, { x: px, z: pz, y: this.world.surfaceHeight(px, pz) + 0.04, yaw: Math.atan2(tx, tz), pitch: 0, speed: 0, brakeHold: 0 });
    });
    this.hooks.toast("You're safe, and your car is mended. Thank you, fire crew and ambulance!");
  }

  // The cold path through the lava: up to 8 points of the way so far, `r`
  // metres to each side, and `round` metres round the last (you).
  _cool(r, round = r) {
    const pts = [];
    const lead = this.lead;
    const corner = this.corner * STEP;
    const turned = lead > corner;
    const n = turned ? 6 : 8;
    for (let k = 0; k < n; k++) pts.push(this._point((Math.min(lead, corner) * k) / (n - 1)));
    if (turned) pts.push(this._point((lead + corner) / 2), this.state === "spraying" ? [this.at.x, this.at.z] : this._point(lead));
    this.volcanoes.cool(pts, r, round);
  }

  // --- The water ------------------------------------------------------------------

  // A jet from the fire engine to (x, z), and steam where it lands.
  _water(on, x = 0, z = 0) {
    if (!on && !this.jet) return;
    this.jet ??= this._buildWater();
    const { water, steam } = this.jet;
    this.hooks.spray(on);
    water.emitRate = on ? 420 : 0;
    steam.emitRate = on ? 22 : 0;
    if (!on) return;
    for (const p of [water, steam]) if (!p.isStarted()) p.start();
    const c = this.crew[0].car;
    const reach = c.type.length * 0.34;
    const from = water.emitter;
    from.set(c.x + Math.sin(c.yaw) * reach, c.y + 3, c.z + Math.cos(c.yaw) * reach);
    const y = this.world.getHeight(x, z) + 0.6;
    const [dx, dy, dz] = [x - from.x, y - from.y, z - from.z];
    const T = clamp(Math.hypot(dx, dz) / 24, 0.45, 2.4);
    const v = [dx / T, dy / T + 6 * T, dz / T]; // (falling at 12 m/s²)
    const wide = 0.9;
    water.direction1.set(v[0] - wide, v[1] - wide, v[2] - wide);
    water.direction2.set(v[0] + wide, v[1] + wide, v[2] + wide);
    water.minLifeTime = T * 0.94;
    water.maxLifeTime = T * 1.04;
    steam.emitter.set(x, y, z);
  }

  _buildWater() {
    const from = this.volcanoes;
    const make = (name, cap, texture) => {
      const p = new ParticleSystem(name, cap, this.scene);
      p.particleTexture = texture; // (shared: a copy of a drawn picture is blank)
      p.emitter = new Vector3();
      p.updateSpeed = 1 / 60;
      p.minEmitPower = p.maxEmitPower = 1;
      p.emitRate = 0;
      p.blendMode = ParticleSystem.BLENDMODE_STANDARD;
      return p;
    };
    const water = make("fireWater", 900, from.wisp.particleTexture);
    water.gravity = new Vector3(0, -12, 0);
    water.minEmitBox = new Vector3(-0.06, -0.06, -0.06);
    water.maxEmitBox = new Vector3(0.06, 0.06, 0.06);
    water.direction1 = new Vector3();
    water.direction2 = new Vector3();
    water.addSizeGradient(0, 0.5, 0.6);
    water.addSizeGradient(1, 1.7, 2.3);
    water.addColorGradient(0, new Color4(0.86, 0.95, 1, 0.95));
    water.addColorGradient(0.75, new Color4(0.8, 0.92, 1, 0.8));
    water.addColorGradient(1, new Color4(0.9, 0.96, 1, 0));
    const steam = make("lavaSteam", 130, from.wisp.particleTexture);
    steam.minEmitBox = new Vector3(-4, 0, -4);
    steam.maxEmitBox = new Vector3(4, 0.4, 4);
    steam.direction1 = new Vector3(-0.7, 1.8, -0.7);
    steam.direction2 = new Vector3(0.9, 4, 0.9);
    steam.minLifeTime = 1.6;
    steam.maxLifeTime = 3.2;
    steam.minAngularSpeed = -0.4;
    steam.maxAngularSpeed = 0.4;
    steam.addSizeGradient(0, 1.6, 2.6);
    steam.addSizeGradient(1, 5, 8);
    steam.addColorGradient(0, new Color4(1, 1, 1, 0));
    steam.addColorGradient(0.2, new Color4(1, 1, 1, 0.32));
    steam.addColorGradient(1, new Color4(1, 1, 1, 0));
    return { water, steam };
  }
}
