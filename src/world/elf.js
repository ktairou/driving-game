import "../elf.css";
import { Color3, Color4, Matrix, MeshBuilder, ParticleSystem, PointLight, Quaternion, StandardMaterial, TransformNode, Vector3 } from "@babylonjs/core";
import { ROAD_HALF_WIDTH } from "./layout.js";
import { buildElf, drawElfFace, elfMaterials, picture } from "./elfModel.js";
import { Area, FIRST_DAY, LAST_DAY, NOTES, buildDay, noteMaterial } from "./elfDays.js";

// The Christmas elf. From the 8th to the 25th of December (by the iPad's own
// date) he's at your house with a new prank every day (elfDays.js). He's
// always caught beside what he's done: a message when the game starts, a
// trail of glittery footprints from your car, and giggling that gets louder
// as you get closer all lead to him. Find him and up he jumps, waving, with a
// note. On Boxing Day he's gone.

const STOREY = 3.3;
const STRIDE = 0.34; // metres between footprints
const HEAR = 32; // metres away you first hear him
const DATE_CHECK = 20; // seconds between looks at the date

// The elf's day on a date (or null: he isn't here).
export function elfDay(date) {
  const d = date.getDate();
  return date.getMonth() === 11 && d >= FIRST_DAY && d <= LAST_DAY ? d : null;
}

// How loud his giggle is, `d` metres away (`muffled`: through a wall).
export function giggleVolume(d, muffled) {
  return Math.max(0, 1 - d / HEAR) ** 1.7 * 0.75 * (muffled ? 0.45 : 1);
}

export class ChristmasElf {
  // hooks: { player() -> { x, y, z } (you, or your car), driving(), car(),
  // camera, note(title, text), shadow(mesh, on), parkGold(x, z) -> the parked
  // car or null, goldThere(car), goldGone(car), takeGold(car), newDay() }
  constructor({ scene, world, home, inside, colliders, audio, hooks }) {
    Object.assign(this, { scene, world, home, inside, colliders, audio, hooks });
    this.day = null;
    this.feet = [];
    this._clock = 0;
    this._dateDue = DATE_CHECK;
    this._seen = null; // the day he was last found
    // The plot's frame, and each floor of the house (see elfDays.js).
    const yaw = Math.atan2(home.tx, home.tz);
    const place = (x, y, z) => {
      const n = new TransformNode("elfPlace", scene);
      n.position.set(x, y, z);
      n.rotation.y = yaw;
      n.computeWorldMatrix(true);
      return n;
    };
    this.yaw = yaw;
    this.outNode = place(home.ox, home.y, home.oz);
    const [hx, hz] = home.at(1, ROAD_HALF_WIDTH + 0.3 + 14 + 7);
    this.floorNodes = [0, 1, 2].map((f) => place(hx, home.y + 0.22 + f * STOREY, hz));
    this.setDay(elfDay(new Date()));
    // (The game can be left open over midnight, or come back to days later without loading afresh.)
    document.addEventListener("visibilitychange", () => !document.hidden && this.checkDate());
  }

  checkDate(now = new Date()) {
    if (this._forced) return;
    const day = elfDay(now);
    if (day === this.day) return;
    this.setDay(day);
    this.hooks.newDay?.();
    this.welcome();
  }

  // ---------- Building a day ----------
  setDay(day) {
    this._clear();
    this.day = day;
    if (!day) return;
    const { scene } = this;
    const M = elfMaterials(scene);
    this._mats = new Set(Object.values(M));
    this._out = []; // what's outdoors
    this._in = []; // what's indoors
    this._undo = []; // put back when the day's over
    this._carFn = null;
    const side = this.home.side;
    const D = {
      scene,
      M,
      out: () => new Area(scene, M, this.outNode, side),
      room: (f) => new Area(scene, M, this.floorNodes[f], side),
      add: (where, meshes) => this._add(where, meshes),
      world: (A, u, y, w) => Vector3.TransformCoordinates(A.vec(u, y, w), A.node.getWorldMatrix()),
      heading: (A, du, dw) => this.yaw + A.yaw(du, dw),
      solid: (places, r) => {
        for (const [u, w] of places) this.colliders.addCircle(...this.home.at(u, w), r);
      },
      car: (fn) => {
        this._carFn = fn;
        this.setCar(this.hooks.car());
      },
      tvs: () => {
        for (const scr of this.inside.screens) {
          const was = { channels: [...scr.channels], channel: scr.channel, on: scr.on };
          const show = (channels, channel, on) => {
            scr.channels.splice(0, scr.channels.length, ...channels);
            scr.channel = channel;
            scr.on = on;
            scr.due = 0;
            scr.draw();
          };
          show(["The Elf Show"], 0, true);
          this._undo.push(() => show(was.channels, was.channel, was.on));
        }
      },
      gold: (u, w, ribbon) => {
        const car = this.hooks.parkGold(...this.home.at(u, w));
        if (!car) return;
        const bow = ribbon({ u, w, y: car.y - this.home.y + 1.2 });
        this._gold = { car, bow };
        this._undo.push(() => this.hooks.takeGold(car));
      },
    };
    const S = (this.spot = buildDay(day, D));
    const indoors = S.where !== "out";
    const A = indoors ? D.room(S.where) : D.out();
    const elf = (this.elf = buildElf(scene, M, indoors ? 1.15 : 1.5));
    elf.pose = S.pose ?? "stand";
    elf.faceYaw = this.yaw + A.yaw(...S.look);
    elf.root.position.copyFrom(D.world(A, S.u, S.y, S.w));
    elf.root.rotation.y = elf.faceYaw;
    const extra = S.dress?.(elf, scene, M);
    this._add(S.where, extra ? [...elf.meshes, extra] : elf.meshes);
    // His note, on a little stand.
    const [nu, ny, nw, face, size = 1] = S.note;
    const sheet = A.sheet("elf_note", noteMaterial(scene, day), nu, ny + 0.19 * size, nw, 0.44 * size, 0.33 * size, face);
    sheet.rotation.x = 0.12;
    const back = Math.hypot(...face);
    A.box("satin", "#7a431c", nu - (face[0] / back) * 0.045, ny, nw - (face[1] / back) * 0.045, 0.04 * size, 0.28 * size, 0.04 * size);
    this._add(S.where, [sheet], true);
    this._add(S.where, A.done("note"));
    this._footprints(S);
    this._sparkles();
    if (!indoors) {
      // After dark a soft light falls on him and his prank, so you can see them.
      const l = (this.light = new PointLight("elfLight", elf.root.position.add(new Vector3(Math.sin(elf.faceYaw) * 1.4, 1.7, Math.cos(elf.faceYaw) * 1.4)), scene));
      l.diffuse = new Color3(1, 0.9, 0.7);
      l.range = 12;
      l.intensity = 0;
      l.includedOnlyMeshes = [...this._out];
    }
    this._near = false;
    this._giggleDue = 2;
    this._outShown = true;
  }

  // Puts meshes outdoors ("out") or on a floor of the house (0 to 2), lit by
  // what lights that place, or shining by themselves (`bright`).
  _add(where, meshes, bright = false) {
    for (const m of meshes) {
      m.isPickable = false;
      if (m.material) this._mats.add(m.material);
    }
    if (where === "out") {
      this._out.push(...meshes);
      if (bright) return;
      for (const m of meshes) {
        m.receiveShadows = true;
        this.hooks.shadow(m, true);
      }
      return;
    }
    this._in.push(...meshes);
    for (const m of meshes) {
      if (!m.material) continue;
      m.material.fogEnabled = false;
      m.material.maxSimultaneousLights = 6;
    }
    this.inside.addProps(bright ? null : where, meshes);
  }

  _clear() {
    if (!this.day) return;
    for (const fn of this._undo) fn();
    this._dropCarParts();
    this._carFn = null;
    this._gold = null;
    this.inside.removeProps(this._in);
    this.inside.glance(0);
    for (const m of this._out) this.hooks.shadow(m, false);
    this.sparkle.dispose(true);
    this.light?.dispose();
    this.light = this.sparkle = null;
    for (const m of [...this._out, ...this._in]) m.dispose(true, false);
    this.elf.dispose();
    for (const m of this._mats) m.dispose(false, true);
    this.elf = this.spot = this.day = null;
    this.feet = [];
  }

  // A trail of little glittery prints: from your car to the house, and through it to him.
  _footprints(S) {
    const { scene, home } = this;
    const t = picture(
      scene,
      "elfFoot",
      64,
      96,
      (g) => {
        const gold = "rgba(255,226,130,0.95)";
        g.fillStyle = g.strokeStyle = gold;
        g.beginPath();
        g.ellipse(32, 46, 15, 24, 0, 0, 7);
        g.fill();
        g.beginPath();
        g.ellipse(32, 80, 12, 12, 0, 0, 7);
        g.fill();
        // (The curly toe.)
        g.lineWidth = 8;
        g.lineCap = "round";
        g.beginPath();
        g.moveTo(32, 30);
        g.quadraticCurveTo(30, 8, 42, 8);
        g.quadraticCurveTo(50, 10, 45, 18);
        g.stroke();
        // Glitter, mostly on the print.
        let seed = 3;
        const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
        for (let k = 0; k < 110; k++) {
          const x = rnd() * 62;
          const y = rnd() * 94;
          const on = ((x - 32) / 15) ** 2 + ((y - 46) / 24) ** 2 < 1 || Math.hypot(x - 32, y - 80) < 12;
          if (!on && rnd() < 0.85) continue;
          g.fillStyle = ["#ffffff", "#ffc42e", "#ff8fd0", "#8ff0ff"][k % 4];
          g.fillRect(x, y, 2 + rnd() * 2, 2 + rnd() * 2);
        }
      },
      true,
    );
    const mat = new StandardMaterial("elfFootMat", scene);
    mat.diffuseTexture = t;
    mat.useAlphaFromDiffuseTexture = true;
    mat.disableLighting = true;
    mat.emissiveColor = Color3.White();
    mat.specularColor = Color3.Black();
    mat.zOffset = -2;
    const prints = { out: [], in: [] };
    let n = 0;
    const step = (kind, x, y, z, yaw) => {
      const s = n++ % 2 ? 0.075 : -0.075;
      prints[kind].push({ x: x + Math.cos(yaw) * s, y, z: z - Math.sin(yaw) * s, yaw, n });
    };
    // Along a line of points, a print every stride. `at(a, b)`: that point in the world.
    let left = 0;
    const walk = (pts, at, height, kind) => {
      for (let i = 1; i < pts.length; i++) {
        const [ax, az] = at(...pts[i - 1]);
        const [bx, bz] = at(...pts[i]);
        const len = Math.hypot(bx - ax, bz - az);
        const yaw = Math.atan2(bx - ax, bz - az);
        while (left < len) {
          const x = ax + ((bx - ax) * left) / len;
          const z = az + ((bz - az) * left) / len;
          step(kind, x, height(x, z), z, yaw);
          left += STRIDE;
        }
        left -= len;
      }
    };
    walk(S.out, (u, w) => home.at(u, w), (x, z) => this.world.surfaceHeight(x, z, home.y + 0.6) + 0.02, "out");
    if (S.trail) {
      const at = (u, w) => home.at(1 + u, ROAD_HALF_WIDTH + 0.3 + 21 + w);
      const base = home.y + 0.22;
      let run = [];
      let floor = 0;
      const flush = () => {
        const y = base + floor * STOREY + 0.022;
        walk(run, at, () => y, "in");
        run = [];
      };
      for (const p of S.trail) {
        if (p !== "up") {
          run.push([p[1], p[2]]);
          continue;
        }
        // Up the stairs: a print on every step.
        const u = floor === 0 ? -2.26 : 2.26;
        run.push([u, 0.95]);
        flush();
        for (let k = 0; k < 16; k++) {
          const [x, z] = at(u, 1 + ((k + 0.5) * 4.6) / 16);
          step("in", x, base + floor * STOREY + ((k + 1) * STOREY) / 17 + 0.012, z, Math.atan2(home.nx, home.nz));
        }
        floor++;
        run.push([u, 5.7]);
      }
      flush();
    }
    this.feet = [];
    for (const kind of ["out", "in"]) {
      const list = prints[kind];
      if (!list.length) continue;
      const mesh = MeshBuilder.CreateGround(`elf_feet_${kind}`, kind === "out" ? { width: 0.2, height: 0.3 } : { width: 0.15, height: 0.23 }, scene);
      // (The inside prints get their own material but share the picture: a
      // cloned DynamicTexture is never "ready", which held the game at
      // "Warming up" on days with a trail through the house.)
      if (kind === "out") mesh.material = mat;
      else {
        const inMat = mat.clone("elfFootMatIn");
        inMat.diffuseTexture?.dispose();
        inMat.diffuseTexture = t;
        mesh.material = inMat;
      }
      const buf = new Float32Array(list.length * 16);
      list.forEach((p, i) => Matrix.Compose(Vector3.One(), Quaternion.RotationAxis(Vector3.Up(), p.yaw), new Vector3(p.x, p.y, p.z)).copyToArray(buf, i * 16));
      mesh.thinInstanceSetBuffer("matrix", buf, 16, true);
      const colours = new Float32Array(list.length * 4).fill(1);
      mesh.thinInstanceSetBuffer("color", colours, 4, false);
      mesh.thinInstanceRefreshBoundingInfo(true);
      this._add(kind === "out" ? "out" : 0, [mesh], true);
      this.feet.push({ kind, mesh, colours, list });
    }
  }

  _sparkles() {
    const t = picture(
      this.scene,
      "elfSparkle",
      64,
      64,
      (g) => {
        const r = g.createRadialGradient(32, 32, 0, 32, 32, 30);
        r.addColorStop(0, "rgba(255,255,255,1)");
        r.addColorStop(0.25, "rgba(255,255,255,0.8)");
        r.addColorStop(1, "rgba(255,255,255,0)");
        g.fillStyle = r;
        g.beginPath();
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          const q = k % 2 ? 7 : 31;
          g.lineTo(32 + Math.cos(a) * q, 32 + Math.sin(a) * q);
        }
        g.fill();
      },
      true,
    );
    const p = (this.sparkle = new ParticleSystem("elfSparkle", 120, this.scene));
    p.particleTexture = t;
    p.blendMode = ParticleSystem.BLENDMODE_ADD;
    p.color1 = new Color4(1, 0.85, 0.4, 1);
    p.color2 = new Color4(1, 0.6, 0.85, 1);
    p.colorDead = new Color4(0.4, 0.2, 0.1, 0);
    p.minSize = 0.03;
    p.maxSize = 0.085;
    p.minLifeTime = 0.6;
    p.maxLifeTime = 1.4;
    p.minEmitPower = 0.15;
    p.maxEmitPower = 0.5;
    p.gravity = new Vector3(0, 0.25, 0);
    p.emitRate = 0;
    p.emitter = new Vector3();
    p.createSphereEmitter(0.5, 1);
    p.start();
  }

  // ---------- Your car (the 14th and 21st) ----------
  // (Called before the old car is thrown away: what's on it goes first.)
  setCar(car) {
    this._dropCarParts();
    if (!this._carFn || !car) return;
    this._carParts = this._carFn(car);
    for (const m of this._carParts) if (m.material) this._mats.add(m.material);
  }

  _dropCarParts() {
    for (const m of this._carParts ?? []) m.dispose(true, false);
    this._carParts = null;
  }

  // ---------- Messages ----------
  welcome() {
    const { day, hooks } = this;
    if (!day) return;
    if (day === FIRST_DAY) hooks.note("Knock knock!", "Someone little is at your front door. Follow the glittery footprints!");
    else if (day === LAST_DAY) hooks.note("Merry Christmas!", "The elf is going home today. Can you find him to say goodbye?");
    else hooks.note("Uh oh! The elf has been naughty.", "Can you find him? Follow the glittery footprints!");
  }

  _found() {
    const { day, elf } = this;
    elf.happy = 5;
    this.sparkle.manualEmitCount = 70;
    this.audio.giggle(0.8, 0);
    this._giggleDue = 1.2;
    this._laughs = 3;
    if (this._seen !== day || this._clock - this._seenAt > 25) {
      this.hooks.note(day === LAST_DAY ? "Goodbye!" : "You found the elf!", `“${NOTES[day]} Love, the Elf”`);
      this._seen = day;
      this._seenAt = this._clock;
    }
  }

  // ---------- Each frame ----------
  update(dt, night) {
    this._clock += dt;
    if ((this._dateDue -= dt) <= 0) {
      this._dateDue = DATE_CHECK;
      this.checkDate();
    }
    if (!this.day) return;
    const { elf, spot, inside, hooks, home } = this;
    const me = hooks.player();
    const indoors = spot.where !== "out";
    const at = elf.root.position;
    const within = inside.on; // you're in the house
    const eye = hooks.camera.globalPosition;
    const you = within ? { x: eye.x, y: eye.y - 1.6, z: eye.z } : me;
    const d = Math.hypot(you.x - at.x, you.z - at.z);
    // (Nothing to draw, or do, while you're away from home.)
    const about = Math.hypot(me.x - home.x, me.z - home.z) < 220;
    if (about !== this._outShown) {
      this._outShown = about;
      this.outNode.setEnabled(about);
      for (const f of this.feet) if (f.kind === "out") f.mesh.setEnabled(about);
      if (!indoors) elf.root.setEnabled(about);
    }
    if (!about) {
      this.sparkle.emitRate = 0;
      return;
    }
    const shown = indoors ? within : !within;
    const place = within ? inside.place : null;
    const t = this._clock;
    if (shown) {
      elf.update(dt, d < 9 ? [you.x, you.z] : null);
      spot.tick?.(dt, t, elf, place && place.f === spot.where ? place : null);
    }
    if (this._gold) {
      const there = hooks.goldThere(this._gold.car);
      for (const m of this._gold.bow) m.setEnabled(there);
      if (hooks.goldGone(this._gold.car)) hooks.takeGold(this._gold.car);
    }
    this.sparkle.emitter.set(at.x, at.y + 0.6, at.z);
    this.sparkle.emitRate = shown && d < 45 ? 10 : 0;
    // The footprints shimmer, in waves that run towards him.
    for (const f of this.feet) {
      if ((f.kind === "in") !== within) continue;
      f.list.forEach((p, i) => f.colours.fill(0.75 + 0.95 * Math.max(0, Math.sin(t * 3.2 - p.n * 0.42)) ** 3, i * 4, i * 4 + 3));
      f.mesh.thinInstanceBufferUpdated("color");
    }
    if (this.light) this.light.intensity = 10 * night;

    // Found him?
    const sameRoom = indoors && place && place.f === spot.where && inside.roomAt(spot.u, spot.w) === place.room;
    const reach = spot.near ?? 2.6;
    const dy = Math.abs(you.y - at.y);
    const close = indoors ? sameRoom && d < reach && (spot.anyHeight || dy < 2) : !within && !hooks.driving() && d < reach && dy < 3;
    if (close && !this._near) {
      this._near = true;
      this._found();
    } else if (this._near && d > reach + 2.2) this._near = false;

    // (He's little: indoors you glance down at him when he's in front of you.)
    if (within) {
      let pitch = 0;
      if (sameRoom && d < 7 && d > 0.6) {
        const f = hooks.camera.getDirection(Vector3.Forward(false));
        const ahead = ((at.x - eye.x) * f.x + (at.z - eye.z) * f.z) / (d * Math.max(0.2, Math.hypot(f.x, f.z)));
        if (ahead > 0.75) pitch = Math.max(-0.42, Math.min(0.2, Math.atan2(at.y + 0.55 - eye.y, d))) * 0.85;
      }
      inside.glance(pitch);
    }

    // Giggling: louder, and more of it, as you get near.
    if ((this._giggleDue -= dt) <= 0) {
      const floors = indoors && place ? Math.abs(place.f - spot.where) : 0;
      const vol = (this.volume = giggleVolume(d + floors * 5, indoors ? !sameRoom : within));
      if (elf.happy > 0 && this._laughs-- > 0) this._giggleDue = 1.2;
      else this._giggleDue = 2.6 + Math.random() * 2 + Math.min(4, d * 0.15);
      if (vol > 0.01) {
        // (From the side he's on.)
        const right = hooks.camera.getDirection(Vector3.RightReadOnly);
        const [dx, dz] = [at.x - eye.x, at.z - eye.z];
        const pan = ((dx * right.x + dz * right.z) / Math.max(1, Math.hypot(dx, dz))) * 0.8;
        if (spot.snore && elf.happy <= 0) this.audio.snore(vol, pan);
        else this.audio.giggle(vol, pan);
      }
    }
  }
}

// The elf's face on the cards that pop up.
export function elfPortrait(canvas) {
  const g = canvas.getContext("2d");
  g.clearRect(0, 0, canvas.width, canvas.height);
  drawElfFace(g, canvas.width * 0.49, canvas.height * 0.6, canvas.width * 0.36, 0, 0.4);
}
