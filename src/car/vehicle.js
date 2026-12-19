import { Quaternion } from "@babylonjs/core";
import { clamp, lerp, smoothstep } from "../noise.js";
import { WHEEL_RADIUS } from "./carModel.js";
import { carBox, boxOverlap } from "./boxes.js";
import { WORLD_LIMIT, SEA_LEVEL } from "../world/layout.js";

const G = 9.81;
const STEP = 1 / 120;

// Arcade-leaning car physics: a "bicycle model" with tyre slip for the flat
// movement, and the ground height under the four wheels for the up/down part.
const LAUNCH_CHARGE = 0.9; // seconds holding Launch for a full charge
const LAUNCH_BOOST = 1.35; // how much harder the car pulls after a launch

export class Vehicle {
  constructor(car, world, colliders, spec = {}) {
    this.world = world;
    this.colliders = colliders;
    this.gripScale = 1; // weather: lower on wet or snowy roads
    this.inWater = false;
    this.rpm = 900;
    this.gear = 1;
    this.slip = 0; // how hard the tyres are sliding, for the squeal sound
    // How hard each tyre scrubs, 0..1 (front left, front right, rear left,
    // rear right): sliding, locking or spinning. For smoke and skid marks.
    this.wheelSlip = [0, 0, 0, 0];
    this.scrub = 0; // the most of those
    this.throttle = 0;
    this.engineOff = false; // out of fuel: no drive (set by the game each frame)
    this.dynamic = []; // moving things to bump into, refreshed every frame
    this.onBump = null;
    this.onImpact = null; // (hit) for dents, sparks and smoke
    this.scrape = 0; // 0..1 while grinding along something
    this.scrapeAt = null;
    this.steerInput = 0; // where the steering wheel is, -1..1
    this.setCar(car, spec);

    this.x = 0;
    this.z = 0;
    this.y = 0;
    this.heading = 0;
    this.vx = 0;
    this.vz = 0;
    this.vy = 0;
    this.yawRate = 0;
    this.steer = 0;
    this.grounded = true;
    this.pitch = 0;
    this.roll = 0;
    this.bodyPitch = 0;
    this.bodyPitchVel = 0;
    this.bodyRoll = 0;
    this.bodyRollVel = 0;
    this.wheelSpin = 0;
    this.accLong = 0;
    this.accLat = 0;
    this.impact = 0;
    this._acc = 0;
    this.speed = 0;
    this.forwardSpeed = 0;
  }

  // Swap in a (possibly different) car model and its handling numbers.
  setCar(car, spec = {}) {
    this.car = car;
    const g = car.geometry;
    this.a = g.frontZ; // CG to front axle
    this.b = -g.rearZ; // CG to rear axle
    this.L = this.a + this.b;
    this.halfTrack = g.halfTrack;
    this.mass = spec.mass ?? 1350;
    // Long vehicles (buses, lorries) are much harder to turn than a car.
    this.inertia = this.mass * (g.length ? Math.max(1.7, (g.length ** 2 + (2 * g.halfWidth) ** 2) / 12) : 1.7);
    this.cgHeight = g.height ? Math.max(0.5, g.height * 0.35) : 0.5;
    this.wheelRadius = car.wheelRadius ?? WHEEL_RADIUS;
    // Circles along the body that bump into things: from bumper to bumper.
    if (g.front !== undefined) {
      this.hitRadius = g.halfWidth * 0.95;
      const first = g.front - this.hitRadius;
      const last = g.rear + this.hitRadius;
      const n = Math.max(3, Math.ceil((first - last) / (this.hitRadius * 1.3)) + 1);
      this.hitOffsets = Array.from({ length: n }, (_, i) => first + ((last - first) * i) / (n - 1));
    } else {
      this.hitRadius = this.halfTrack * 0.98;
      this.hitOffsets = [this.a - 0.15, 0, -this.b + 0.1];
    }
    // The box it is to other cars (boxes.js): bumper to bumper, side to side.
    this.box = g.front !== undefined ? { hl: (g.front - g.rear) / 2, off: (g.front + g.rear) / 2, hw: g.halfWidth } : { hl: this.L / 2 + 0.7, off: (this.a - this.b) / 2, hw: this.halfTrack + 0.15 };
    this.power = spec.power ?? 300000; // W
    this.maxDrive = spec.maxDrive ?? 10500; // N
    this.brakeForce = 15000 * (this.mass / 1350);
    this.reverseForce = 4200 * (this.mass / 1350);
    this.drag = spec.drag ?? 0.42;
    this.rolling = 32;
    this.corneringFront = 95000 * (this.mass / 1350);
    this.corneringRear = 102000 * (this.mass / 1350);
    this.baseGrip = spec.grip ?? 1.15;
    this.redline = spec.redline ?? 7800;
    this.gears = spec.gears ?? [3.2, 2.2, 1.65, 1.3, 1.05, 0.86];
  }

  // Bumper to bumper, in metres.
  get length() {
    return this.car.geometry.length ?? 4.6;
  }

  get grip() {
    return this.baseGrip * this.gripScale;
  }

  // (`y`, if given, is about how high you're being put: on the road there,
  // not on a bridge passing over it.)
  place(x, z, heading, y) {
    this.x = x;
    this.z = z;
    this.heading = heading;
    this.vx = this.vz = this.vy = 0;
    this.yawRate = 0;
    this.steer = 0;
    this.launchCharge = 0;
    this.launchTime = 0;
    this.steerInput = 0;
    this.y = this.world.surfaceHeight(x, z, y);
    this.grounded = true;
    this._updateTilt(true);
    this.sync();
  }

  _wheelPoints() {
    const s = Math.sin(this.heading);
    const c = Math.cos(this.heading);
    const pts = [];
    for (const [lz, lx] of [[this.a, -this.halfTrack], [this.a, this.halfTrack], [-this.b, -this.halfTrack], [-this.b, this.halfTrack]]) {
      // forward = (s, c), right = (c, -s)
      const x = this.x + s * lz + c * lx;
      const z = this.z + c * lz - s * lx;
      pts.push(this.world.surfaceHeight(x, z, this.y));
    }
    return pts; // FL, FR, RL, RR
  }

  _updateTilt(snap) {
    const [fl, fr, rl, rr] = this._wheelPoints();
    const front = (fl + fr) / 2;
    const rear = (rl + rr) / 2;
    const left = (fl + rl) / 2;
    const right = (fr + rr) / 2;
    let pitch = Math.atan2(rear - front, this.L);
    let roll = Math.atan2(right - left, this.halfTrack * 2);
    let k = snap ? 1 : 0.35;
    if (!this.grounded && !snap) {
      // In the air: nose follows the flight path gently, no snapping to the ground.
      pitch = clamp(-Math.atan2(this.vy, Math.max(this.speed, 1)) * 0.6, -0.45, 0.45);
      roll = 0;
      k = 0.03;
    }
    this.pitch = lerp(this.pitch, pitch, k);
    this.roll = lerp(this.roll, roll, k);
    this.groundUnderCar = (fl + fr + rl + rr) / 4;
    this.wheelGround = [fl, fr, rl, rr];
  }

  update(dt, input) {
    this._acc += Math.min(dt, 0.1);
    this.impact = Math.max(0, this.impact - dt * 2);
    while (this._acc >= STEP) {
      this._step(STEP, input);
      this._acc -= STEP;
    }
    this.sync();
  }

  _step(dt, input) {
    // (Where it was, so a push through a wall can be undone: _keepOutOfWalls.)
    const px = this.x;
    const pz = this.z;
    const ph = this.heading;
    const s = Math.sin(this.heading);
    const c = Math.cos(this.heading);
    // forward = (s, c), right = (c, -s)
    let vLong = this.vx * s + this.vz * c;
    let vLat = this.vx * c - this.vz * s;
    const speed = Math.hypot(this.vx, this.vz);

    // --- Steering ---------------------------------------------------------------
    // Speed-sensitive, like a modern car: full lock is tight in town, but at
    // speed it's limited to what the tyres can hold (about 1.1 g), so the same
    // wheel movement is gentler the faster you go.
    const maxSteer = clamp((12.5 * this.L) / Math.max(speed * speed, 1), 0.04, 0.6);
    let target;
    if (input.steerAngle !== undefined) {
      // The self-driver asks for a road-wheel angle directly.
      target = clamp(input.steerAngle, -maxSteer, maxSteer);
      this.steerInput = target / maxSteer;
    } else {
      // The wheel moves smoothly toward where your thumb (or a key) puts it...
      const wheelRate = input.steerAnalog ? 9 : Math.abs(input.steer) < Math.abs(this.steerInput) ? 3.2 : 1.8;
      this.steerInput += clamp(input.steer - this.steerInput, -wheelRate * dt, wheelRate * dt);
      // ...and small movements near the centre do very little, for fine control.
      const w = this.steerInput;
      target = Math.sign(w) * Math.pow(Math.abs(w), 1.35) * maxSteer;
    }
    // The front wheels can't snap round instantly.
    const rack = lerp(2.4, 0.6, clamp(speed / 35, 0, 1));
    this.steer += clamp(target - this.steer, -rack * dt, rack * dt);

    // --- Engine, brakes, reverse ----------------------------------------------
    let drive = 0;
    let brake = 0;
    // Out of fuel (or being filled up): the engine gives nothing, but the
    // brakes and steering still work and the car rolls on to a stop.
    let throttle = this.engineOff ? 0 : input.throttle;
    const pedalBrake = input.brake;
    // Launch: held at a standstill, the car is held on its brakes while the
    // revs build (over LAUNCH_CHARGE seconds); let go and it sets off flat
    // out by itself for a moment, pulling harder than usual for a few
    // seconds (longer the fuller the charge), with the back wheels spinning.
    const launchHeld = !!input.launch && !this.engineOff && this.grounded;
    this.launchHold = launchHeld && speed < 1.5;
    if (this.launchHold) {
      this.launchCharge = Math.min(1, (this.launchCharge ?? 0) + dt / LAUNCH_CHARGE);
      throttle = 0;
      brake += 1;
    } else if (this.launchCharge > 0) {
      if (!launchHeld && this.launchCharge > 0.25) {
        this.launchTime = 1.5 + 2 * this.launchCharge;
        this.launchAuto = 1.2;
      }
      this.launchCharge = 0;
    }
    let boost = 1;
    if (this.launchTime > 0) {
      this.launchTime -= dt;
      this.launchAuto -= dt;
      // (Braking or reversing calls it off.)
      if (pedalBrake > 0 || input.reverse > 0 || this.engineOff) this.launchTime = 0;
      else {
        if (this.launchAuto > 0) throttle = 1;
        boost = LAUNCH_BOOST;
      }
    }
    if (throttle > 0) {
      if (vLong > -0.8) drive = throttle * boost * Math.min(this.maxDrive, this.power / Math.max(Math.abs(vLong), 1));
      else brake += throttle;
    }
    // The brake only ever slows or holds the car; Reverse backs it up
    // (stopping it first if it is still rolling forwards).
    if (pedalBrake > 0) brake += pedalBrake;
    // The speed limiter (main.js sets speedCap, in m/s; Infinity: none):
    // the power fades out over the last 1.2 m/s below it, and above it the
    // brakes come on (harder the further over, up to 4.5 m/s²).
    this.limiting = false;
    if (Number.isFinite(this.speedCap) && vLong > 0) {
      const room = this.speedCap - vLong;
      if (room < 1.2) {
        drive *= clamp(room / 1.2, 0, 1);
        this.limiting = throttle > 0;
      }
      if (room < 0) brake += (Math.min(-room * 4, 4.5) * this.mass) / this.brakeForce;
    }
    // A dead engine drags a little, so the car rolls to a stop rather than creeping on.
    const engineDrag = this.engineOff ? 0.02 : 0;
    const reverse = this.engineOff ? 0 : input.reverse ?? 0;
    if (reverse > 0) {
      if (vLong > 0.8) brake += reverse;
      else if (vLong > -8) drive -= reverse * this.reverseForce; // reverse tops out near 18 mph
    }
    const handbrake = input.handbrake;

    let fLong = drive;
    if (this.grounded) {
      const brakeF = clamp(brake + engineDrag, 0, 1) * this.brakeForce + (handbrake ? 5500 : 0);
      // Brakes stop the car, they never push it backwards.
      const maxStop = (Math.abs(vLong) * this.mass) / dt;
      fLong -= Math.sign(vLong) * Math.min(brakeF, maxStop);
      fLong -= this.drag * vLong * Math.abs(vLong) + this.rolling * vLong;
    } else {
      fLong = 0;
    }

    // Slow speeds: the slip model gets twitchy, so steer "on rails" instead.
    const lowSpeed = clamp(1 - speed / 5, 0, 1);

    // --- Tyres ----------------------------------------------------------------------
    let fLat = 0;
    let torque = 0;
    let slipAmount = 0;
    let scrubF = 0;
    let scrubR = 0;
    if (this.grounded) {
      const weight = this.mass * G;
      const transfer = (this.cgHeight / this.L) * this.mass * this.accLong;
      const nf = Math.max(0, (weight * this.b) / this.L - transfer);
      const nr = Math.max(0, (weight * this.a) / this.L + transfer);
      const dir = vLong >= 0 ? 1 : -1;
      const vAbs = Math.max(Math.abs(vLong), 0.5);
      const slipF = Math.atan2(vLat + this.yawRate * this.a, vAbs) - this.steer * dir;
      const slipR = Math.atan2(vLat - this.yawRate * this.b, vAbs);
      const rearGrip = this.grip * (handbrake ? 0.42 : 1) * (1 - 0.12 * throttle * clamp(1 - speed / 25, 0, 1));
      const fyF = clamp(-this.corneringFront * slipF, -this.grip * nf, this.grip * nf);
      const fyR = clamp(-this.corneringRear * slipR, -rearGrip * nr, rearGrip * nr);
      fLat = fyF * Math.cos(this.steer) + fyR;
      // (Only when going forwards and not crawling: otherwise this part of the
      // tyre force wrongly acts as a brake, and backing up on full lock stalls.)
      if (vLong > 0) fLong += -fyF * Math.sin(this.steer) * (1 - lowSpeed);
      torque = this.a * fyF * Math.cos(this.steer) - this.b * fyR;
      slipAmount = speed > 3 ? Math.max(Math.abs(slipF), Math.abs(slipR)) + (handbrake ? 0.15 : 0) + (brake > 0 && speed > 12 ? 0.05 : 0) : 0;

      // How hard the tyres scrub, for smoke and skid marks (only read: none of
      // this changes how the car moves). Sideways slides; braking hard from
      // speed (over about 60 km/h, more so where the brakes are strong for
      // the grip, or the road is slippery); the handbrake; and wheelspin as a
      // very powerful car pulls away (most cars only in the wet).
      const fast = smoothstep(3, 8, speed);
      const lock = clamp(((clamp(brake, 0, 1) * this.brakeForce) / (this.mass * G * this.grip) - 0.8) * 4, 0, 1) * smoothstep(16, 26, speed);
      const spin = drive > 0 ? throttle * smoothstep(0.62, 0.8, (this.maxDrive * boost) / (this.mass * G * this.grip)) * (1 - smoothstep(3, 16, vLong)) : 0;
      scrubF = Math.max(smoothstep(0.1, 0.3, Math.abs(slipF)) * fast, lock);
      scrubR = Math.max(smoothstep(0.1, 0.3, Math.abs(slipR)) * fast, lock, handbrake && speed > 2 ? 1 : 0, spin);
    }
    this.slip = lerp(this.slip, slipAmount, 0.2);
    const ws = this.wheelSlip;
    ws[0] = ws[1] = lerp(ws[0], scrubF, 0.15);
    ws[2] = ws[3] = lerp(ws[2], scrubR, 0.15);
    this.scrub = Math.max(ws[0], ws[2]);

    const aLong = fLong / this.mass;
    const aLat = fLat / this.mass;
    this.accLong = lerp(this.accLong, aLong, 0.1);
    this.accLat = lerp(this.accLat, aLat, 0.1);
    vLong += aLong * dt;
    vLat += aLat * dt;
    if (this.grounded) {
      this.yawRate += (torque / this.inertia) * dt;
      const kinematic = (vLong * Math.tan(this.steer)) / this.L;
      this.yawRate = lerp(this.yawRate, kinematic, lowSpeed * 0.5);
      vLat *= 1 - lowSpeed * 0.3;
      this.yawRate *= 1 - 0.6 * dt; // a little yaw damping keeps it friendly
    } else {
      this.yawRate *= 1 - 0.8 * dt;
    }
    const holds = !this.rollsBack || brake > 0.5; // (parked where it stops, or held by the brake)
    if (Math.abs(vLong) < 0.05 && throttle === 0 && !(reverse > 0) && holds) vLong = 0;

    this.heading += this.yawRate * dt;
    const s2 = Math.sin(this.heading);
    const c2 = Math.cos(this.heading);
    this.vx = s2 * vLong + c2 * vLat;
    this.vz = c2 * vLong - s2 * vLat;

    // Gravity pulls you down hills (but a stopped car stays parked, unless
    // it's learning hill starts with its foot off the brake: lessonMore.js).
    if (this.grounded && !(holds && !(reverse > 0) && speed < 1.5 && (throttle === 0 || this.rollsBack))) {
      const n = this.world.getNormal(this.x, this.z, 1.5, this.y);
      this.vx += n[0] * G * n[1] * dt;
      this.vz += n[2] * G * n[1] * dt;
    }

    this.x += this.vx * dt;
    this.z += this.vz * dt;

    // Cliffs and steep cuttings act like walls.
    if (this.grounded) {
      const n = this.world.getNormal(this.x, this.z, 1.5, this.y);
      if (n[1] < 0.66) {
        const h = Math.hypot(n[0], n[2]) || 1;
        const ox = n[0] / h;
        const oz = n[2] / h; // points downhill, away from the wall
        const into = this.vx * ox + this.vz * oz;
        if (into < 0) {
          this.vx -= ox * into * 1.2;
          this.vz -= oz * into * 1.2;
          this.x -= ox * into * dt;
          this.z -= oz * into * dt;
          this.impact = Math.max(this.impact, clamp(-into / 20, 0, 0.6));
        }
      }
    }

    this._collide();
    this._keepOutOfWalls(px, pz, ph);

    // --- Up and down ---------------------------------------------------------------
    this._updateTilt(false);
    const ground = this.groundUnderCar;
    if (this.grounded) {
      const predicted = this.y + this.vy * dt - G * dt * dt;
      if (ground < predicted - 0.03 && speed > 8) {
        this.grounded = false; // crest at speed: take off
        this.vy += -G * dt;
        this.y = predicted;
      } else {
        // Vertical speed from following the ground, capped so a sudden step in
        // the terrain can't store up a huge launch for the next crest.
        const newVy = clamp((ground - this.y) / dt, -15, 10);
        this.vy = lerp(this.vy, newVy, 0.5);
        this.y = ground;
      }
    } else {
      this.vy -= G * dt;
      this.y += this.vy * dt;
      if (this.y <= ground) {
        const hit = Math.max(0, -this.vy);
        this.y = ground;
        this.vy = 0;
        this.grounded = true;
        this.bodyPitchVel += hit * 0.04;
        this.impact = Math.max(this.impact, clamp(hit / 12, 0, 1));
        this.landings = (this.landings ?? 0) + 1; // (a hop, not a crash: lessons.js)
      }
    }

    // Fell off a bridge or drove into the sea.
    this.inWater = this.y < SEA_LEVEL - 0.7 && ground < SEA_LEVEL;
    if (this.inWater) {
      this.vx *= 0.96;
      this.vz *= 0.96;
    }

    // --- Engine revs (for the sound): a simple automatic gearbox -------------
    const wheelRpm = (Math.abs(vLong) / this.wheelRadius) * 9.549;
    const finalDrive = 3.4;
    let geared = wheelRpm * this.gears[this.gear - 1] * finalDrive;
    if (geared > this.redline * 0.9 && this.gear < this.gears.length) this.gear++;
    else if (this.gear > 1 && wheelRpm * this.gears[this.gear - 2] * finalDrive < this.redline * 0.62) this.gear--;
    geared = wheelRpm * this.gears[this.gear - 1] * finalDrive;
    let free = 900 + throttle * (this.grounded ? 1400 : 4000); // revs when slow / in the air
    // (Held for a launch: the revs climb and hang, fluttering a little.)
    if (this.launchHold) free = this.redline * (0.45 + 0.3 * this.launchCharge + 0.02 * Math.sin(performance.now() / 45));
    this.rpm = lerp(this.rpm, clamp(Math.max(geared, free), 800, this.redline), 0.12);
    this.throttle = throttle;

    // --- Body lean (springy) ------------------------------------------------------
    const pitchTarget = clamp(-this.accLong * 0.006, -0.06, 0.06);
    const rollTarget = clamp(this.accLat * 0.006, -0.07, 0.07);
    this.bodyPitchVel += ((pitchTarget - this.bodyPitch) * 120 - this.bodyPitchVel * 12) * dt;
    this.bodyPitch += this.bodyPitchVel * dt;
    this.bodyRollVel += ((rollTarget - this.bodyRoll) * 110 - this.bodyRollVel * 11) * dt;
    this.bodyRoll += this.bodyRollVel * dt;

    this.wheelSpin += (vLong / this.wheelRadius) * dt;
    this.speed = speed;
    this.forwardSpeed = vLong;
  }

  _collide() {
    // Edge of the world.
    const lim = WORLD_LIMIT;
    if (Math.abs(this.x) > lim) {
      this.x = Math.sign(this.x) * lim;
      this.vx *= -0.3;
    }
    if (Math.abs(this.z) > lim) {
      this.z = Math.sign(this.z) * lim;
      this.vz *= -0.3;
    }
    // Three circles along the car's length.
    const s = Math.sin(this.heading);
    const c = Math.cos(this.heading);
    const radius = this.hitRadius;
    let scrape = 0;
    for (const off of this.hitOffsets) {
      const cx = this.x + s * off;
      const cz = this.z + c * off;
      let hit = this.colliders.resolveCircle(cx, cz, radius, this.y);
      let other = null;
      // Moving things: other cars and people.
      for (const o of this.dynamic) {
        if (o.car) continue; // (cars are boxes: below)
        // (Not something on another level: a car on a bridge above or below.)
        const oy = o.car?.y ?? o.person?.y;
        if (oy !== undefined && Math.abs(oy - this.y) > 3) continue;
        const hx = hit ? hit.x : cx;
        const hz = hit ? hit.z : cz;
        const dx = hx - o.x;
        const dz = hz - o.z;
        const d = Math.hypot(dx, dz);
        const min = radius + o.r;
        if (d < min && d > 1e-4) {
          const depth = min - d;
          if (o.person) {
            // People get knocked out of the way rather than stopping the car.
            o.person.x -= (dx / d) * depth;
            o.person.z -= (dz / d) * depth;
            o.person.pause = Math.max(o.person.pause ?? 0, 1.5);
            this.vx *= 0.997;
            this.vz *= 0.997;
            continue;
          }
          hit = { x: hx + (dx / d) * depth, z: hz + (dz / d) * depth, nx: dx / d, nz: dz / d, depth };
          other = o;
          this.onBump?.(o, Math.hypot(this.vx, this.vz));
        }
      }
      if (!hit) continue;
      this.x += hit.x - cx;
      this.z += hit.z - cz;
      // Where on the car it was hit, from the car's centre.
      const rx = s * off - hit.nx * radius;
      const rz = c * off - hit.nz * radius;
      const r = this._impulse(rx, rz, hit.nx, hit.nz, other?.car);
      if (!r) continue;
      const at = {
        x: this.x + rx,
        y: this.y + 0.55,
        z: this.z + rz,
        nx: hit.nx,
        nz: hit.nz,
        // The same in the car's own space (x right, z forward).
        lx: rx * c - rz * s,
        lz: rx * s + rz * c,
        nlx: hit.nx * c - hit.nz * s,
        nlz: hit.nx * s + hit.nz * c,
        speed: r.into,
      };
      if (r.into > 2.5) {
        this.impact = Math.max(this.impact, clamp(r.into / 15, 0, 1));
        this.onImpact?.(at);
      }
      if (r.slide > 2 && r.slide / 20 > scrape) {
        scrape = clamp(r.slide / 20, 0, 1);
        this.scrapeAt = at;
      }
    }
    // Other cars, as boxes (boxes.js), where they are now: pushed out of
    // them, then out of any wall that push put us into.
    const me = carBox(this.x, this.z, this.heading, this.box.hl, this.box.hw, this.box.off);
    for (const o of this.traffic ?? []) {
      if (Math.abs(o.x - this.x) > 14 || Math.abs(o.z - this.z) > 14) continue;
      if (Math.abs(o.y - this.y) > 3) continue; // (on a bridge above or a road below)
      const hit = boxOverlap(me, carBox(o.x, o.z, o.yaw, o.type.length / 2, o.type.halfWidth));
      if (!hit) continue;
      this.x += hit.nx * hit.depth;
      this.z += hit.nz * hit.depth;
      me.x += hit.nx * hit.depth;
      me.z += hit.nz * hit.depth;
      this.onBump?.(o, Math.hypot(this.vx, this.vz));
      const rx = hit.cx - this.x;
      const rz = hit.cz - this.z;
      const r = this._impulse(rx, rz, hit.nx, hit.nz, o);
      if (!r) continue;
      const at = { x: hit.cx, y: this.y + 0.55, z: hit.cz, nx: hit.nx, nz: hit.nz, lx: rx * c - rz * s, lz: rx * s + rz * c, nlx: hit.nx * c - hit.nz * s, nlz: hit.nx * s + hit.nz * c, speed: r.into };
      if (r.into > 2.5) {
        this.impact = Math.max(this.impact, clamp(r.into / 15, 0, 1));
        this.onImpact?.(at);
      }
      if (r.slide > 2 && r.slide / 20 > scrape) {
        scrape = clamp(r.slide / 20, 0, 1);
        this.scrapeAt = at;
      }
      for (const off of this.hitOffsets) {
        const cx = this.x + s * off;
        const cz = this.z + c * off;
        const wall = this.colliders.resolveCircle(cx, cz, radius, this.y);
        if (wall) {
          this.x += wall.x - cx;
          this.z += wall.z - cz;
        }
      }
    }
    this.scrape = lerp(this.scrape, scrape, 0.25);
  }

  // Wall-pushing can't win against a shove: another car pressing you into a
  // building could push your middle past its wall, and the wall then pushed
  // you out on its far side, into the building, where you couldn't be seen.
  // So if any of the car's bumper circles crossed a wall or post on its way
  // this step, go back to where it was, bouncing off a little.
  _keepOutOfWalls(px, pz, ph) {
    const s0 = Math.sin(ph);
    const c0 = Math.cos(ph);
    const s1 = Math.sin(this.heading);
    const c1 = Math.cos(this.heading);
    for (const off of this.hitOffsets) {
      const ax = px + s0 * off;
      const az = pz + c0 * off;
      const dx = this.x + s1 * off - ax;
      const dz = this.z + c1 * off - az;
      const len = Math.hypot(dx, dz);
      if (len < 1e-4) continue;
      const hit = this.colliders.rayDistance(ax, az, dx / len, dz / len, len, this.y);
      // (0: it started inside something small; leave that to the usual push.)
      if (hit > 0 && hit < len - 1e-4) {
        this.x = px;
        this.z = pz;
        this.heading = ph;
        this.vx *= -0.2;
        this.vz *= -0.2;
        this.yawRate *= 0.5;
        return;
      }
    }
  }

  // A crash, worked out as a push at the point of contact: it stops the car
  // going into the obstacle (with only a little bounce, as metal crumples
  // rather than springs), drags it along the surface with friction, and
  // twists it round if the hit is off-centre. `other` is a traffic car, whose
  // own movement counts too. Returns how fast it went in and slid, or null.
  _impulse(rx, rz, nx, nz, other) {
    // How the point of contact is moving: the car's travel plus its spin.
    let vx = this.vx + this.yawRate * rz;
    let vz = this.vz - this.yawRate * rx;
    if (other?.moving) {
      vx -= Math.sin(other.yaw) * other.speed;
      vz -= Math.cos(other.yaw) * other.speed;
    }
    const vn = vx * nx + vz * nz;
    if (vn >= 0) return null;
    const invM = 1 / this.mass;
    // A crash is spread over a moment as the car crumples, so it twists the
    // car less than one sharp knock would: use a larger turning inertia.
    const invI = 1 / (this.inertia * 2.2);
    const restitution = 0.12;
    const friction = 0.55;
    const rn = rz * nx - rx * nz;
    const j = (-(1 + restitution) * vn) / (invM + rn * rn * invI);
    const tx = -nz;
    const tz = nx;
    const vt = vx * tx + vz * tz;
    const rt = rz * tx - rx * tz;
    const jt = clamp(-vt / (invM + rt * rt * invI), -friction * j, friction * j);
    this.vx += (j * nx + jt * tx) * invM;
    this.vz += (j * nz + jt * tz) * invM;
    this.yawRate = clamp(this.yawRate + (j * rn + jt * rt) * invI, -3, 3);
    return { into: -vn, slide: Math.abs(vt) };
  }

  sync() {
    const { root, body, wheels, steeringPivot, steeringAxis } = this.car;
    root.position.set(this.x, this.y, this.z);
    root.rotation.set(this.pitch, this.heading, this.roll);
    body.rotation.set(this.bodyPitch, 0, this.bodyRoll);
    // Cabin steering wheel matches the on-screen wheel (160 degrees each way).
    if (steeringPivot) Quaternion.RotationAxisToRef(steeringAxis, this.steerInput * 2.8, steeringPivot.rotationQuaternion);
    // Wheels: steer the fronts, spin all, and let each follow the ground a bit.
    const planeAt = (lz, lx) => this.y - Math.tan(this.pitch) * lz + Math.tan(this.roll) * lx;
    wheels.forEach((w, i) => {
      w.steer.rotation.y = w.front ? this.steer : 0;
      w.spin.rotation.x = this.wheelSpin;
      const groundAt = this.wheelGround ? this.wheelGround[w.groundIndex ?? i] : this.y;
      const target = this.grounded ? clamp(groundAt - planeAt(w.rest.z, w.rest.x), -0.16, 0.16) : -0.08;
      w.offset = lerp(w.offset, target, 0.3);
      w.steer.position.y = w.rest.y + w.offset;
    });
  }
}
