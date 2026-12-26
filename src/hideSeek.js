import { MeshBuilder, StandardMaterial, Color3 } from "@babylonjs/core";
import { pickRivals } from "./race.js";
import { CAR_COLOURS } from "./traffic.js";
import { AutoDriver, raceProfile } from "./navigation.js";
import { clamp } from "./noise.js";
import { moveBody, poseCar } from "./streetRace.js";
import { OffRoad } from "./offRoad.js";
import { el, resultCard, LEVEL_NAMES } from "./raceUi.js";
import "./hideSeek.css";

// Hide and seek: one hider and 5 to 10 seekers, all in ordinary cars. You
// are the hider (and everyone else hunts you) or one of the seekers (and the
// rest are on your team), picked at the start or by chance.
//
// Part one (4 minutes): the hider keeps out of the way, blending in with the
// traffic. Each seeker's radar says roughly which way the hider is and how
// far. A seeker who stays close fills the team's Found bar: full, and the
// seekers win. Part two (4 minutes): a finish zone appears somewhere, and the
// hider wins by getting into it before the bar fills. Neither by the end: a draw.
//
// Powers: a seeker close enough to see the hider can Ping, which shows the
// hider to every seeker for 20 seconds. The hider can Shake off: the seekers
// nearby brake hard, all their radars and pings stop for 20 seconds, and the
// hider's car goes see-through for a moment, through the other cars. Each
// power then needs a rest before it can be used again.
//
// The other players are computer drivers: their cars are drawn by the traffic
// (as cars with `racing: true`, which it leaves alone) and moved here as
// simple bodies that follow the roads (streetRace.js moveBody), each steered
// by its own self-driver (navigation.js) along a route worked out now and
// then to where it wants to go. A seeker after a hider who's off the road
// gets as near as the roads go, then drives on across country (offRoad.js),
// and goes back to the roads when the hider does. (The computer's hider stays
// on the roads.)
// One game at a time: idle -> loading (the other cars) -> countdown ->
// playing -> over, then Play again or Leave.

const NAMES = ["Ruby", "Finn", "Isla", "Theo", "Poppy", "Arlo", "Ivy", "Jude", "Willow", "Ezra", "Mabel", "Otis"];
const MIN_SEEKERS = 5;
const MAX_SEEKERS = 10;

// How hard, for you. Seekers (when you hide): how they corner (m/s²
// sideways), brake (m/s²), how fast through towns (m/s), their engines
// compared with yours, how far they can see you (m), and how often (s) and
// how roughly (a share of the distance) their radars tell them where you are.
// The hider (when you seek): how near a seeker gets before it notices (m)
// and runs, its engine, and how fast it goes when it runs (m/s: anywhere,
// and in towns). `fill`: seconds of one seeker close to fill the bar.
const LEVELS = {
  easy: {
    seek: { lat: 5.2, brake: 5.5, town: 15, power: 0.85, sight: 60, radarEvery: 14, radarErr: 0.5 },
    hide: { notice: 55, power: 0.85, top: 30, town: 14 },
    fillYouHide: 20,
    fillYouSeek: 9,
  },
  medium: {
    seek: { lat: 6.6, brake: 6.8, town: 19, power: 0.95, sight: 85, radarEvery: 10, radarErr: 0.35 },
    hide: { notice: 90, power: 1, top: 36, town: 17 },
    fillYouHide: 15,
    fillYouSeek: 12,
  },
  hard: {
    seek: { lat: 8, brake: 8.2, town: 24, power: 1.05, sight: 120, radarEvery: 6, radarErr: 0.25 },
    hide: { notice: 130, power: 1.08, top: 44, town: 20 },
    fillYouHide: 11,
    fillYouSeek: 16,
  },
};
// Off the road: metres from the road's middle that count as off it, and how
// fast the seekers go there (m/s).
const OFF = 14;
const FIELD_TOP = { easy: 11, medium: 15, hard: 19 };
const TEAM = LEVELS.medium.seek; // your team-mates, when you seek
const CRUISE = { lat: 3.5, brake: 4.5, town: 13, top: 24 }; // the hider blending in
const RUN = { lat: 6.6, brake: 6.8 }; // the hider getting away (and its level's speeds and engine)
const TOP = 95;

const HIDE_FOR = 240; // seconds of part one
const RUN_FOR = 240; // and of part two
const COUNT_IN = 3; // seconds of "3, 2, 1" before it starts
const DETECT = 40; // metres: a seeker this close fills the bar
const ZONE_R = 30; // metres: the finish zone's size
const PING_RANGE = 250; // metres: near enough to see the hider, to ping
const PING_FOR = 20;
const PING_REST = 45;
const SHAKE_FOR = 20;
const SHAKE_REST = 60;
const SHAKE_REACH = 80; // metres: seekers this near brake hard
const STUN = 3; // seconds a shaken-off seeker brakes for (you: half that)
const GHOST = 6; // seconds the hider's car is see-through
const YOUR_RADAR = 3; // seconds between your radar's guesses
const ROUTES_PER_FRAME = 1;
const STILL = { steerAngle: 0, throttle: 0, brake: 1, handbrake: true };

const fmt = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
const shuffle = (a) => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

export class HideSeek {
  // hooks: { entry() -> your garage entry, toast(text), ready() -> may a game
  //   start now, onStart(), guide(route, name) (null to clear: the way to the
  //   zone on the sat nav), ghost(on) (your car see-through, through other
  //   cars), kinds: { load(id), release(ids) } }
  // minimap: the little map (map.js), which shows the players.
  constructor({ scene, world, colliders, navigator, vehicle, traffic, audio, fuel, settings, save, minimap, hooks }) {
    Object.assign(this, { scene, world, navigator, vehicle, traffic, audio, fuel, settings, save, minimap, hooks });
    this.offRoad = new OffRoad({ world, colliders, traffic });
    this.state = "idle";
    this.ais = [];
    this.loaded = new Set();
    this.queue = [];
    const kept = settings.hideSeek ?? {};
    this.opts = {
      role: ["hider", "seeker", "random"].includes(kept.role) ? kept.role : "random",
      seekers: clamp(Math.round(kept.seekers ?? MIN_SEEKERS), MIN_SEEKERS, MAX_SEEKERS),
      level: LEVELS[kept.level] ? kept.level : "medium",
      wins: { hider: kept.wins?.hider ?? 0, seeker: kept.wins?.seeker ?? 0 },
    };
    // You, as the computer drivers see you (so they don't drive into you).
    this.youCar = { moving: true, x: 0, z: 0, yaw: 0, speed: 0, type: { length: 4.6 } };
    this.others = [this.youCar];
    this._ctl = { steer: 0, throttle: 0, brake: 1, reverse: 0, handbrake: true, steerAnalog: false };
    this.zoneMesh = null;
    this.hideFor = HIDE_FOR; // (a tester can make the game shorter)
    this.runFor = RUN_FOR;
    this._buildUi();
  }

  get active() {
    return this.state !== "idle";
  }

  // Your car's ghostly moment (main.js leaves other cars out of your way).
  get ghost() {
    return this.active && this.you === "hider" && this.ghostLeft > 0;
  }

  // --- On screen ---------------------------------------------------------------

  _buildUi() {
    this.panel = el(
      "div",
      "panel",
      `<div class="panel-card race-card hs-card">
        <h2>Hide and seek</h2>
        <div class="hs-setup">
          <p class="note">One hider, lots of seekers. The seekers' radar shows roughly where the hider is. Stay close to the hider to fill the Found bar. After 4 minutes a finish zone appears: the hider wins by getting there first.</p>
          <div class="row"><div class="label">You are</div><div class="seg hs-roles"><button data-v="hider">Hider</button><button data-v="seeker">Seeker</button><button data-v="random">Surprise me</button></div></div>
          <div class="row"><div class="label">Seekers</div><div class="hs-count"><button class="hs-less" aria-label="Fewer seekers">−</button><b></b><button class="hs-more" aria-label="More seekers">+</button></div></div>
          <div class="row"><div class="label">How hard</div><div class="seg hs-levels">${Object.entries(LEVEL_NAMES).map(([id, name]) => `<button data-v="${id}">${name}</button>`).join("")}</div></div>
          <p class="note hs-wins"></p>
          <div class="race-buttons"><button class="secondary hs-cancel">Not now</button><button class="primary hs-start">Start</button></div>
        </div>
        <div class="hs-stop" hidden>
          <p class="note">Stop this game of hide and seek?</p>
          <div class="race-buttons"><button class="secondary hs-keep">Keep playing</button><button class="primary hs-quit">Stop the game</button></div>
        </div>
      </div>`,
    );
    this.panel.hidden = true;
    document.body.appendChild(this.panel);
    const $ = (s) => this.panel.querySelector(s);
    const pick = (sel, key) =>
      $(sel).addEventListener("click", (e) => {
        const v = e.target.closest("button")?.dataset.v;
        if (!v) return;
        this.opts[key] = v;
        this._keep();
        this._markPanel();
      });
    pick(".hs-roles", "role");
    pick(".hs-levels", "level");
    const count = (by) => {
      this.opts.seekers = clamp(this.opts.seekers + by, MIN_SEEKERS, MAX_SEEKERS);
      this._keep();
      this._markPanel();
    };
    $(".hs-less").addEventListener("click", () => count(-1));
    $(".hs-more").addEventListener("click", () => count(1));
    $(".hs-cancel").addEventListener("click", () => (this.panel.hidden = true));
    $(".hs-start").addEventListener("click", () => this.start());
    $(".hs-keep").addEventListener("click", () => (this.panel.hidden = true));
    $(".hs-quit").addEventListener("click", () => this.end());

    this.hud = el(
      "div",
      "hs-hud",
      `<div class="hs-top"><b class="hs-phase"></b><span class="hs-clock"></span></div>
       <div class="hs-bar"><span>Found</span><i><em></em></i></div>
       <div class="hs-radar"><svg viewBox="0 0 24 24" class="hs-arrow"><path d="M12 3l6 15-6-3.5L6 18z"/></svg><span></span></div>`,
    );
    this.hud.hidden = true;
    document.getElementById("hud").appendChild(this.hud);
    this.ui = {
      phase: this.hud.querySelector(".hs-phase"),
      clock: this.hud.querySelector(".hs-clock"),
      bar: this.hud.querySelector(".hs-bar em"),
      arrow: this.hud.querySelector(".hs-arrow"),
      radar: this.hud.querySelector(".hs-radar span"),
    };
    this.powerBtn = document.getElementById("btn-power");
    this.powerBtn?.addEventListener("click", () => this.power());
    this.resultUi = resultCard({ onAgain: () => this.again(), onLeave: () => this.end() });
  }

  _keep() {
    this.settings.hideSeek = { ...this.opts, wins: { ...this.opts.wins } };
    this.save(this.settings);
  }

  _markPanel() {
    const $ = (s) => this.panel.querySelector(s);
    for (const b of $(".hs-roles").querySelectorAll("button")) b.classList.toggle("on", b.dataset.v === this.opts.role);
    for (const b of $(".hs-levels").querySelectorAll("button")) b.classList.toggle("on", b.dataset.v === this.opts.level);
    $(".hs-count b").textContent = this.opts.seekers;
    $(".hs-less").disabled = this.opts.seekers <= MIN_SEEKERS;
    $(".hs-more").disabled = this.opts.seekers >= MAX_SEEKERS;
    const w = this.opts.wins;
    $(".hs-wins").textContent = w.hider || w.seeker ? `Your wins: ${w.hider} as the hider, ${w.seeker} as a seeker.` : "";
  }

  // The button at the top: the panel to start a game, or to stop the one that's on.
  open() {
    const playing = this.active;
    if (!playing && !this.hooks.ready()) {
      this.hooks.toast("Hide and seek starts when you're driving");
      return;
    }
    this.panel.querySelector(".hs-setup").hidden = playing;
    this.panel.querySelector(".hs-stop").hidden = !playing;
    this._markPanel();
    this.panel.hidden = false;
  }

  _lowFuel() {
    if (this.fuel.auto || Math.round(this.fuel.level * 100) > 15) return false;
    this.hooks.toast(this.fuel.electric ? "Too little charge for hide and seek. Charge up first (see the map)" : "Too little fuel for hide and seek. Fill up first (see the map)");
    return true;
  }

  // --- Starting, again, leaving ----------------------------------------------

  async start() {
    this.panel.hidden = true;
    if (this.active || this._lowFuel()) return;
    this.you = this.opts.role === "random" ? (Math.random() < 0.5 ? "hider" : "seeker") : this.opts.role;
    this.level = this.opts.level;
    this.lv = LEVELS[this.level];
    this.count = this.opts.seekers;
    this.hooks.onStart();
    this.state = "loading";
    const token = (this._token = {});
    // Their cars: as near yours in power as there are, with only a few new
    // kinds of vehicle loaded (and let go again afterwards).
    // (The seekers; or the hider and your team-mates, who with you make up the seekers.)
    const entries = pickRivals(this.hooks.entry(), this.count, (id) => !!this.traffic.type(id));
    const mine = new Set();
    const types = [];
    for (const g of entries) {
      const id = g.model ?? "gt";
      const had = !!this.traffic.type(id);
      const got = await this.hooks.kinds.load(id);
      if (!had && got === id) mine.add(id);
      types.push(this.traffic.type(got));
    }
    if (this._token !== token) {
      this.hooks.kinds.release([...mine]);
      return;
    }
    for (const id of mine) this.loaded.add(id);
    const names = shuffle([...NAMES]);
    this.ais = entries.map((g, i) => {
      const type = types[i];
      const length = type.length ?? 4.6;
      const car = { moving: true, racing: true, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, speed: 0, stopTimer: 0, type, colour: CAR_COLOURS[(i * 3 + 2) % CAR_COLOURS.length] };
      const body = { x: 0, z: 0, heading: 0, speed: 0, forwardSpeed: 0, vx: 0, vz: 0, impact: 0, steer: 0, L: length * 0.6, a: length * 0.3, b: length * 0.3, halfTrack: (type.halfWidth ?? 1) * 0.85, length };
      // When you seek, the first is the hider and the rest your team.
      const role = this.you === "seeker" && i === 0 ? "hider" : "seeker";
      return { name: names[i % names.length], role, entry: g, spec: g.spec, car, body, driver: new AutoDriver(this.world, null), k: 1 };
    });
    this._begin();
  }

  // Everyone in place and the clock at zero; then 3, 2, 1, go.
  _begin() {
    const v = this.vehicle;
    const mine = this.hooks.entry().spec;
    const pw = mine.power / mine.mass;
    // Where they start: the seekers well away from the hider, your team-mates
    // (when you seek) round about you, the hider further off.
    const hider = this.ais.find((a) => a.role === "hider");
    const seekers = this.ais.filter((a) => a.role === "seeker");
    let spots;
    if (this.you === "hider") spots = this._spots(v.x, v.z, 800, 1500, seekers.length, 150, 450);
    else spots = this._spots(v.x, v.z, 120, 420, seekers.length, 60);
    const hiderSpot = hider ? this._spots(v.x, v.z, 800, 1400, 1, 0, 450)[0] : null;
    for (const ai of this.ais) {
      const s = ai === hider ? hiderSpot : spots[seekers.indexOf(ai)];
      const towards = ai === hider ? null : this.you === "hider" ? v : hiderSpot;
      this._place(ai, s ?? { x: v.x + 60, z: v.z + 60 }, towards);
      const level = ai.role === "hider" ? { power: this.lv.hide.power } : this.you === "hider" ? this.lv.seek : TEAM;
      ai.k = clamp(pw / (ai.spec.power / ai.spec.mass), 0.6, 1.8) * level.power * (1 + (Math.random() - 0.5) * 0.04);
      Object.assign(ai, { goal: null, routeEnd: null, routeAge: 0, radarTimer: Math.random() * 2, stun: 0, slow: 0, sees: false, queued: false, score: 0, mode: "cruise", calm: 0, profileKind: null, field: null, back: null, noField: 0, measured: null });
      ai.driver.stop();
      if (!this.traffic.cars.includes(ai.car)) this.traffic.cars.push(ai.car);
      poseCar(this.world, ai.body, ai.car);
    }
    this.queue = [];
    this.traffic.clearAround(v.x, v.z, 30);
    this.state = "countdown";
    this.clock = 0;
    this.t = 0;
    this.bar = 0;
    this.youScore = 0;
    this.pingLeft = 0;
    this.youPingRest = 0;
    this.aiPingRest = 10;
    this.radarOff = 0;
    this.shakeRest = 0;
    this.ghostLeft = 0;
    this.youStun = 0;
    this.zone = null;
    this.winner = null;
    this.resultIn = null;
    this.beeped = 0;
    this.yourGuess = null;
    this.yourGuessTimer = 0;
    this.hooks.ghost(false);
    this.resultUi.el.hidden = true;
    this.hud.hidden = false;
    this.minimap.extra = { zoom: 0.65, marks: [] }; // (about 550 m all round)
    if (this.zoneMesh) this.zoneMesh.setEnabled(false);
    this._shown = {};
    this.hooks.toast(this.you === "hider" ? `You're the hider! ${this.count} seekers are coming. Hide!` : `You're a seeker! Find the hider with ${this.count - 1} team-mates`);
    this._hud();
  }

  again() {
    if (this.state !== "over" || this._lowFuel()) return;
    // (Same cars and players; a new spread of places, roles as picked.)
    const role = this.opts.role === "random" ? (Math.random() < 0.5 ? "hider" : "seeker") : this.opts.role;
    if (role !== this.you) {
      // The other side this time: who's the hider changes too.
      this.you = role;
      this.ais.forEach((ai, i) => (ai.role = this.you === "seeker" && i === 0 ? "hider" : "seeker"));
    }
    this._begin();
  }

  // Back to driving, from wherever the game had got to.
  end() {
    if (this.state === "idle") {
      this.panel.hidden = true;
      return;
    }
    this._token = null;
    this.traffic.cars = this.traffic.cars.filter((c) => !c.racing);
    this.ais = [];
    this.queue = [];
    this.hooks.kinds.release([...this.loaded]);
    this.loaded.clear();
    this.hooks.guide(null);
    this.hooks.ghost(false);
    this.minimap.extra = null;
    if (this.zoneMesh) this.zoneMesh.setEnabled(false);
    this.state = "idle";
    this.panel.hidden = true;
    this.resultUi.el.hidden = true;
    this.hud.hidden = true;
    if (this.powerBtn) this.powerBtn.hidden = true;
  }

  // Road points `min` to `max` metres' drive from (x, z) (and, where there
  // are enough, at least `clear` metres away as the crow flies), `n` of them
  // at least `apart` metres from each other (or as near that as there are).
  _spots(x, z, min, max, n, apart, clear = 0) {
    let all = this.navigator.around(x, z, min, max);
    if (all.length < n) all = this.navigator.around(x, z, min / 3, max * 1.5);
    const open = all.filter((p) => (p.x - x) ** 2 + (p.z - z) ** 2 >= clear * clear);
    if (open.length >= n * 4) all = open;
    shuffle(all);
    const out = [];
    for (let gap = apart; out.length < n && gap >= 0; gap = gap > 10 ? gap / 2 : -1) {
      for (const p of all) {
        if (out.length >= n) break;
        if (out.includes(p)) continue;
        if (out.every((q) => (q.x - p.x) ** 2 + (q.z - p.z) ** 2 >= gap * gap)) out.push(p);
      }
    }
    while (out.length < n && all.length) out.push(all[out.length % all.length]);
    return out;
  }

  // On the road at `p`, facing along it (the way nearer `towards`, if given).
  _place(ai, p, towards) {
    const { road, index } = this.world.network.nearest(p.x, p.z);
    let [tx, tz] = road?.tangents?.[index] ?? [0, 1];
    const want = towards ? [towards.x - p.x, towards.z - p.z] : [Math.random() - 0.5, Math.random() - 0.5];
    if (tx * want[0] + tz * want[1] < 0) {
      tx = -tx;
      tz = -tz;
    }
    const b = ai.body;
    b.x = p.x;
    b.z = p.z;
    b.heading = Math.atan2(tx, tz);
    b.speed = b.forwardSpeed = b.vx = b.vz = b.steer = 0;
  }

  // --- Each frame ------------------------------------------------------------

  // Your car's controls: held still for the countdown and while shaken off
  // (the steering stays yours then), yours the rest of the time.
  controls(input) {
    const c = this._ctl;
    if (this.state === "loading" || this.state === "countdown" || this.youStun > 0) {
      c.steer = this.youStun > 0 ? input.steer : 0;
      c.steerAnalog = input.steerAnalog;
      c.throttle = 0;
      c.brake = 1;
      c.handbrake = this.vehicle.speed < 0.3;
      return c;
    }
    return input;
  }

  // Where the hider is: you, or the computer's hider.
  _hider() {
    if (this.you === "hider") return this.vehicle;
    return this.ais.find((a) => a.role === "hider")?.body ?? this.vehicle;
  }

  // Every seeker's position (yours too, when you seek): [{ x, z, ai }].
  _seekers() {
    const list = this.ais.filter((a) => a.role === "seeker").map((a) => ({ x: a.body.x, z: a.body.z, ai: a }));
    if (this.you === "seeker") list.push({ x: this.vehicle.x, z: this.vehicle.z, ai: null });
    return list;
  }

  update(dt) {
    if (this.state === "idle" || this.state === "loading") return;
    const v = this.vehicle;
    const yc = this.youCar;
    yc.x = v.x;
    yc.z = v.z;
    yc.yaw = v.heading;
    yc.speed = v.speed;
    yc.type.length = v.length;
    this.clock += dt;
    if (this.state === "countdown") {
      const n = Math.min(COUNT_IN + 1, Math.floor(this.clock) + 1);
      if (n !== this.beeped) {
        this.beeped = n;
        if (this.audio.ctx) this.audio.beep(n > COUNT_IN);
        if (n > COUNT_IN) {
          this.state = "playing";
          this.hooks.toast(this.you === "hider" ? "Go! Hide from the seekers" : "Go! Find the hider");
        }
      }
      for (const ai of this.ais) poseCar(this.world, ai.body, ai.car);
      return this._hud();
    }
    if (this.state === "over") {
      for (const ai of this.ais) this._drive(ai, STILL, dt);
      if (this.resultIn !== null) {
        this.resultIn -= dt;
        if (this.resultIn <= 0) {
          this.resultIn = null;
          this.resultUi.el.hidden = false;
        }
      }
      return;
    }
    this.t += dt;
    const was = this.t - dt;
    if (was < this.hideFor && this.t >= this.hideFor) this._openZone();
    for (const k of ["pingLeft", "youPingRest", "aiPingRest", "radarOff", "shakeRest", "youStun"]) this[k] = Math.max(0, this[k] - dt);
    if (this.ghostLeft > 0) {
      this.ghostLeft -= dt;
      if (this.ghostLeft <= 0) this.hooks.ghost(false);
    }
    // The computer players think, then drive.
    for (const ai of this.ais) {
      if (ai.role === "seeker") this._seekerThinks(ai, dt);
      else this._hiderThinks(ai, dt);
    }
    for (let k = 0; k < ROUTES_PER_FRAME && this.queue.length; k++) this._route(this.queue.shift());
    for (const ai of this.ais) this._driveAi(ai, dt);
    // The Found bar: filled by every seeker close to the hider (two at most count).
    const h = this._hider();
    let near = 0;
    for (const s of this._seekers()) {
      if ((s.x - h.x) ** 2 + (s.z - h.z) ** 2 > DETECT * DETECT) continue;
      near++;
      if (s.ai) s.ai.score += dt;
      else this.youScore += dt;
    }
    const fill = this.you === "hider" ? this.lv.fillYouHide : this.lv.fillYouSeek;
    this.bar = Math.min(1, this.bar + (Math.min(near, 2) / fill) * dt);
    if (this.bar >= 1) return this._over("seekers");
    if (this.zone && Math.hypot(h.x - this.zone.x, h.z - this.zone.z) < ZONE_R) return this._over("hider");
    if (this.t >= this.hideFor + this.runFor) return this._over(null);
    this._yourRadar(dt);
    this._hud();
  }

  // --- The computer players --------------------------------------------------

  // A seeker: straight for the hider when it can see it (or the hider's been
  // pinged), else where its radar says, roughly, now and then.
  _seekerThinks(ai, dt) {
    const hider = this._hider();
    const b = ai.body;
    const d = Math.hypot(hider.x - b.x, hider.z - b.z);
    // (Heading for where the hider will be by the time it gets there, roughly.)
    const lead = Math.min(5, d / 30);
    const h = { x: hider.x + (hider.vx ?? 0) * lead, z: hider.z + (hider.vz ?? 0) * lead };
    const radar = this.radarOff <= 0;
    const lv = this.you === "hider" ? this.lv.seek : TEAM;
    const sees = ai.stun <= 0 && d < lv.sight * (radar ? 1 : 0.5);
    // Just spotted it: tell the others (now and then).
    if (sees && !ai.sees && radar && this.pingLeft <= 0 && this.aiPingRest <= 0) this._ping(ai);
    ai.sees = sees;
    const exact = sees || (this.pingLeft > 0 && radar);
    ai.radarTimer -= dt;
    ai.routeAge += dt;
    if (exact) ai.goal = { x: h.x, z: h.z, exact: true };
    else if (radar && ai.radarTimer <= 0) {
      ai.radarTimer = lv.radarEvery * (0.8 + Math.random() * 0.4);
      const err = Math.min(300, d * lv.radarErr) + 30;
      const a = Math.random() * Math.PI * 2;
      ai.goal = { x: h.x + Math.cos(a) * err, z: h.z + Math.sin(a) * err, exact: false };
    } else if (!ai.goal || (ai.goal.exact && !exact)) {
      // Lost sight with no radar to go on: on to where it saw it last, then
      // looking round about.
      const a = Math.random() * Math.PI * 2;
      ai.goal = ai.goal ? { ...ai.goal, exact: false } : { x: b.x + Math.cos(a) * 300, z: b.z + Math.sin(a) * 300, exact: false };
    }
    if (!ai.driver.active && !ai.goal.exact && ai.routeAge > 2 && ai.routeEnd && Math.hypot(ai.routeEnd.x - b.x, ai.routeEnd.z - b.z) < 40) {
      // Got there and nothing: a fresh guess straight away (or a look round).
      if (radar) ai.radarTimer = 0;
      else {
        const a = Math.random() * Math.PI * 2;
        ai.goal = { x: b.x + Math.cos(a) * 300, z: b.z + Math.sin(a) * 300, exact: false };
      }
    }
    const g = ai.goal;
    if (this._crossCountry(ai, g, d, dt)) return;
    const off = ai.routeEnd ? Math.hypot(ai.routeEnd.x - g.x, ai.routeEnd.z - g.z) : Infinity;
    const want = !ai.driver.active ? ai.routeAge > 0.5 : g.exact ? off > Math.max(25, d * 0.3) && ai.routeAge > 1.5 : off > 80 && ai.routeAge > 4;
    if (want) this._want(ai, g, "seek");
  }

  // Should this seeker be off the road? (True while it is.) It leaves the road
  // when where it's going is off it, and either the roads take it no nearer or
  // straight across is as good; it heads for the nearest road again when where
  // it's going is on one, some way off, or when it can't get there.
  _crossCountry(ai, g, d, dt) {
    const b = ai.body;
    ai.noField = Math.max(0, ai.noField - dt);
    const dg = Math.hypot(g.x - b.x, g.z - b.z);
    const goalOff = this._offRoadBy(ai, g, dt);
    if (!ai.field) {
      if (ai.noField > 0 || goalOff < OFF || dg < 12) return false;
      const arrived = ai.routeEnd && !ai.driver.active && !ai.queued && ai.routeAge > 0.5;
      if (!(arrived ? dg < 1200 : dg < goalOff * 1.5 + 20 || (g.exact && dg < 100))) return false;
      ai.driver.stop();
      ai.back = null;
      this.offRoad.start(ai);
      return true;
    }
    const here = this.world.getRoadDistance(b.x, b.z);
    if (ai.back) {
      // On its way back to the road: there, or the hider's off it again.
      if (here < 6 || Math.hypot(ai.back.x - b.x, ai.back.z - b.z) < 8 || (ai.field.gaveUp && here < 40)) return this._toRoad(ai);
      if (ai.noField <= 0 && goalOff >= OFF && dg < 400) {
        ai.back = null;
        this.offRoad.start(ai);
      } else if (ai.field.gaveUp) this.offRoad.start(ai);
      return true;
    }
    if (ai.field.gaveUp) ai.noField = 20;
    if (ai.field.gaveUp || (goalOff < OFF && dg > 90) || dg > 1300) {
      if (here < 6) return this._toRoad(ai);
      const { road, index } = this.world.network.nearest(b.x, b.z);
      ai.back = { x: road.points[index][0], z: road.points[index][1] };
      this.offRoad.start(ai);
      return true;
    }
    // Got to where the radar said and nothing: a fresh guess.
    if (!g.exact && dg < 14) {
      if (this.radarOff <= 0) ai.radarTimer = 0;
      else {
        const a = Math.random() * Math.PI * 2;
        ai.goal = { x: b.x + Math.cos(a) * 80, z: b.z + Math.sin(a) * 80, exact: false };
      }
    }
    return true;
  }

  // How far where it's going is from a road. (The world only knows that close
  // to the roads, and says "very far" beyond: then it's measured, which takes
  // a while, so now and then. A goal out in the sea counts as on the road:
  // no use driving off after it.)
  _offRoadBy(ai, g, dt) {
    if (this.world.getHeight(g.x, g.z) < 0.3) return 0;
    const d = this.world.getRoadDistance(g.x, g.z);
    if (d < 1000) return d;
    const m = ai.measured;
    if (m) m.age += dt;
    if (!m || m.age > 1 || Math.hypot(m.x - g.x, m.z - g.z) > 40) ai.measured = { x: g.x, z: g.z, age: Math.random() * 0.3, d: this.world.network.nearest(g.x, g.z).dist };
    return ai.measured.d;
  }

  // Back on the road: a route from here.
  _toRoad(ai) {
    ai.field = null;
    ai.back = null;
    ai.routeEnd = null;
    ai.routeAge = 1;
    return false;
  }

  // The hider: blends in with the traffic, driving about at the traffic's
  // pace; runs when a seeker gets near (or it's been pinged); shakes them off
  // when they're right on it; and in part two heads for the zone.
  _hiderThinks(ai, dt) {
    const b = ai.body;
    let dn = Infinity;
    for (const s of this._seekers()) dn = Math.min(dn, Math.hypot(s.x - b.x, s.z - b.z));
    ai.routeAge += dt;
    if (dn < 35 && this.bar > 0.2 && this.shakeRest <= 0) this._shake(ai);
    if (this.zone) {
      if (ai.mode !== "zone" || (!ai.driver.active && ai.routeAge > 2)) {
        ai.mode = "zone";
        this._want(ai, { x: this.zone.x, z: this.zone.z }, "run");
      }
      return;
    }
    const notice = this.lv.hide.notice;
    const seen = dn < notice || (this.pingLeft > 0 && dn < notice * 2.5);
    if (seen) {
      ai.calm = 0;
      if (ai.mode !== "run" || (ai.routeAge > 6 && dn < notice * 0.6) || !ai.driver.active) {
        ai.mode = "run";
        this._want(ai, this._away(b), "run");
      }
      return;
    }
    ai.calm += dt;
    if (ai.mode === "run" && ai.calm > 8) ai.mode = "cruise";
    if (!ai.driver.active && ai.routeAge > 1) {
      const far = this.navigator.around(b.x, b.z, 300, 900);
      const p = far.length ? far[Math.floor(Math.random() * far.length)] : { x: b.x + 200, z: b.z };
      this._want(ai, p, ai.mode === "run" ? "run" : "cruise");
    }
  }

  // Somewhere a good way off, as far as can be from every seeker.
  _away(b) {
    const all = this.navigator.around(b.x, b.z, 500, 1100);
    const seekers = this._seekers();
    let best = null;
    let bestD = -1;
    for (let k = 0; k < 40 && all.length; k++) {
      const p = all[Math.floor(Math.random() * all.length)];
      let d = Infinity;
      for (const s of seekers) d = Math.min(d, (s.x - p.x) ** 2 + (s.z - p.z) ** 2);
      if (d > bestD) {
        bestD = d;
        best = p;
      }
    }
    return best ?? { x: b.x - 300, z: b.z };
  }

  // A new route wanted (worked out a few a frame, in turn).
  _want(ai, goal, kind) {
    ai.next = { x: goal.x, z: goal.z, kind };
    ai.routeAge = 0;
    if (!ai.queued) {
      ai.queued = true;
      this.queue.push(ai);
    }
  }

  _route(ai) {
    ai.queued = false;
    if (!this.ais.includes(ai) || !ai.next || ai.field) return;
    const b = ai.body;
    const { x, z, kind } = ai.next;
    const r = this.navigator.route(b.x, b.z, x, z);
    ai.routeAge = 0;
    if (!r || r.points.length < 3) {
      ai.routeEnd = { x: b.x, z: b.z };
      return;
    }
    const grip = this.vehicle.gripScale;
    let p;
    if (kind === "cruise") p = CRUISE;
    else if (kind === "run") p = { ...RUN, town: this.lv.hide.town, top: this.lv.hide.top };
    else {
      const lv = this.you === "hider" ? this.lv.seek : TEAM;
      p = { lat: lv.lat, brake: lv.brake, town: lv.town, top: TOP };
    }
    const profile = raceProfile(r.points, { lat: p.lat * grip, brake: p.brake * grip, town: p.town, top: p.top });
    ai.driver.startRace(r, { profile, self: ai.car, others: this.others });
    const end = r.points[r.points.length - 1];
    ai.routeEnd = { x: end.x, z: end.z };
  }

  _driveAi(ai, dt) {
    const b = ai.body;
    const car = ai.car;
    // Bumped by you: it loses a little speed.
    if (car.stopTimer > 0) {
      b.speed *= 0.85;
      car.stopTimer = 0;
    }
    if (ai.stun > 0) {
      ai.stun -= dt;
      return this._drive(ai, STILL, dt);
    }
    if (ai.field) return this._driveField(ai, dt);
    const ctl = ai.driver.active ? ai.driver.drive(b, this.traffic, dt) : STILL;
    this._drive(ai, ctl, dt);
    // Somehow well off its route, or stuck a long while: a new way from here.
    ai.slow = ai.driver.active && b.speed < 0.5 ? ai.slow + dt : 0;
    if (ai.driver.active && (ai.driver.offBy > 30 || ai.slow > 8) && ai.next && !ai.queued) {
      ai.slow = 0;
      this._want(ai, ai.next, ai.next.kind);
    }
  }

  // Across country. (Up to the hider's car but not into it.)
  _driveField(ai, dt) {
    const b = ai.body;
    const goal = ai.back ?? ai.goal;
    const top = FIELD_TOP[this.you === "hider" ? this.level : "medium"];
    const hider = this.ais.find((a) => a.role === "hider");
    const ctl = this.offRoad.drive(ai, goal, { top, stop: !ai.back && goal.exact ? 9 : 0, skip: hider?.car ?? null }, dt);
    const was = { x: b.x, z: b.z };
    if (ctl.back) this.offRoad.backUp(ai, ctl, dt);
    else moveBody(b, ai.spec, ai.k, ctl, dt, this.vehicle.gripScale * 0.8);
    this.offRoad.bump(ai, was);
    poseCar(this.world, b, ai.car);
  }

  _drive(ai, ctl, dt) {
    moveBody(ai.body, ai.spec, ai.k, ctl, dt, this.vehicle.gripScale);
    poseCar(this.world, ai.body, ai.car);
  }

  // --- Powers ----------------------------------------------------------------

  // Your power button: Ping (seeker) or Shake off (hider).
  power() {
    if (this.state !== "playing") return;
    if (this.you === "hider") {
      if (this.shakeRest > 0) return this.hooks.toast(`Shake off is resting: ready in ${Math.ceil(this.shakeRest)} s`);
      return this._shake(null);
    }
    if (this.radarOff > 0) return this.hooks.toast(`Your radar is off for ${Math.ceil(this.radarOff)} s more`);
    if (this.youPingRest > 0) return this.hooks.toast(`Ping is resting: ready in ${Math.ceil(this.youPingRest)} s`);
    const h = this._hider();
    if (Math.hypot(h.x - this.vehicle.x, h.z - this.vehicle.z) > PING_RANGE) return this.hooks.toast("Too far to ping. Get closer to the hider first");
    this._ping(null);
  }

  // `by` (a computer seeker, or null for you) shows the hider to every seeker.
  _ping(by) {
    this.pingLeft = PING_FOR;
    if (by) this.aiPingRest = PING_FOR + PING_REST;
    else this.youPingRest = PING_FOR + PING_REST;
    if (this.audio.ctx) this.audio.beep(true);
    if (this.you === "hider") this.hooks.toast(`${by.name} spotted you! The seekers can all see you for ${PING_FOR} seconds`);
    else if (by) this.hooks.toast(`${by.name} pinged the hider! It's on your map for ${PING_FOR} seconds`);
    else this.hooks.toast(`Pinged! Everyone can see the hider for ${PING_FOR} seconds`);
  }

  // `by` (the computer's hider, or null for you) shakes the seekers off.
  _shake(by) {
    this.shakeRest = SHAKE_FOR + SHAKE_REST;
    this.radarOff = SHAKE_FOR;
    this.pingLeft = 0;
    this.ghostLeft = GHOST;
    const h = by ? by.body : this.vehicle;
    for (const s of this._seekers()) {
      if (Math.hypot(s.x - h.x, s.z - h.z) > SHAKE_REACH) continue;
      if (s.ai) {
        s.ai.stun = STUN;
        s.ai.body.speed *= 0.35;
      } else this.youStun = STUN / 2;
    }
    if (this.audio.ctx) this.audio.beep(false);
    if (by) this.hooks.toast(`${by.name} shook you off! Your radar is off for ${SHAKE_FOR} seconds`);
    else {
      this.hooks.ghost(true);
      this.hooks.toast(`Shaken off! Their radars are off for ${SHAKE_FOR} seconds`);
    }
  }

  // --- The zone, and the end -------------------------------------------------

  // Part two: a finish zone somewhere a good drive from the hider.
  _openZone() {
    const h = this._hider();
    const p = this._spots(h.x, h.z, 1100, 2000, 1, 0)[0];
    if (!p) return;
    this.zone = { x: p.x, z: p.z };
    this._zoneMesh(p);
    if (this.audio.ctx) this.audio.ding();
    if (this.you === "hider") {
      const r = this.navigator.route(h.x, h.z, p.x, p.z);
      if (r) this.hooks.guide(r, "the finish zone");
      this.hooks.toast("The finish zone is open! Follow the blue line to get there first");
    } else this.hooks.toast("The finish zone is open! Stop the hider getting there");
  }

  _zoneMesh(p) {
    if (!this.zoneMesh) {
      const m = MeshBuilder.CreateCylinder("hideSeekZone", { diameter: ZONE_R * 2, height: 40, tessellation: 40, cap: 0 }, this.scene);
      const mat = new StandardMaterial("hideSeekZone", this.scene);
      mat.emissiveColor = new Color3(1, 0.82, 0.2);
      mat.diffuseColor = Color3.Black();
      mat.specularColor = Color3.Black();
      mat.disableLighting = true;
      mat.alpha = 0.28;
      mat.backFaceCulling = false;
      m.material = mat;
      m.isPickable = false;
      this.zoneMesh = m;
    }
    this.zoneMesh.position.set(p.x, this.world.getHeight(p.x, p.z) + 20, p.z);
    // (Only you see it as the hider: the seekers don't know where it is.)
    this.zoneMesh.setEnabled(this.you === "hider");
  }

  _over(winner) {
    this.state = "over";
    this.winner = winner;
    this.hooks.guide(null);
    this.hooks.ghost(false);
    this.ghostLeft = 0;
    if (this.zoneMesh) this.zoneMesh.setEnabled(false);
    if (this.powerBtn) this.powerBtn.hidden = true;
    const won = winner === (this.you === "hider" ? "hider" : "seekers");
    if (won) {
      this.opts.wins[this.you]++;
      this._keep();
    }
    if (this.audio.ctx) (won ? this.audio.ding() : this.audio.beep(false));
    this._result(won);
    this.resultIn = 1.3;
    this._hud();
  }

  _result(won) {
    const h = this.you === "hider" ? "hider" : "seeker";
    let title;
    if (!this.winner) title = "Time's up! Nobody won";
    else if (h === "hider") title = won ? "You got away!" : "Found!";
    else title = won ? "Found them!" : "They got away!";
    const hiderAi = this.ais.find((a) => a.role === "hider");
    const hiderName = h === "hider" ? "You" : hiderAi.name;
    const out = this.winner === "hider" ? "Got away" : this.winner === "seekers" ? "Found" : "Still hiding";
    const seekers = this.ais.filter((a) => a.role === "seeker").map((a) => ({ name: a.name, score: a.score }));
    if (h === "seeker") seekers.push({ name: "You", score: this.youScore, you: true });
    seekers.sort((a, b) => b.score - a.score);
    const hiderRow = { name: hiderName, time: "Hider", gap: out, you: h === "hider" };
    const seekerRows = seekers.map((s) => ({ name: s.name, time: "Seeker", gap: `${Math.round(s.score)} s close`, you: !!s.you }));
    const rows = this.winner === "hider" ? [hiderRow, ...seekerRows] : [...seekerRows, hiderRow];
    this.resultUi.fill({
      place: won ? 0 : -1,
      title,
      sub: `${h === "hider" ? "You hid" : "You were a seeker"} · ${this.count} seekers · ${LEVEL_NAMES[this.level]}`,
      stats: [
        ["Time", fmt(this.t)],
        ["Found bar", `${Math.round(this.bar * 100)}%`],
        h === "hider" ? ["Part", this.zone ? "Two" : "One"] : ["You were close", `${Math.round(this.youScore)} s`],
      ],
      notes: [],
      rows,
      again: "Play again",
    });
  }

  // --- What you see ----------------------------------------------------------

  // Your radar, as a seeker: roughly where the hider is, a fresh guess every
  // few seconds (exactly, when it's pinged or right near).
  _yourRadar(dt) {
    if (this.you !== "seeker") return;
    const h = this._hider();
    const d = Math.hypot(h.x - this.vehicle.x, h.z - this.vehicle.z);
    this.yourGuessTimer -= dt;
    if (this.radarOff > 0) return;
    if (this.pingLeft > 0 || d < 60) {
      this.yourGuess = { x: h.x, z: h.z, r: 0 };
      this.yourGuessTimer = 0;
      return;
    }
    if (this.yourGuessTimer > 0 && this.yourGuess) return;
    this.yourGuessTimer = YOUR_RADAR;
    const r = clamp(d * 0.25, 60, 250);
    const a = Math.random() * Math.PI * 2;
    const k = Math.random() * 0.8;
    this.yourGuess = { x: h.x + Math.cos(a) * r * k, z: h.z + Math.sin(a) * r * k, r };
  }

  _far(m) {
    if (this.settings.units === "mph") {
      const yd = m * 1.0936;
      return yd >= 1760 ? `${(yd / 1760).toFixed(1)} miles` : `${Math.max(10, Math.round(yd / 10) * 10)} yards`;
    }
    return m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.max(10, Math.round(m / 10) * 10)} m`;
  }

  _hud() {
    const v = this.vehicle;
    const ui = this.ui;
    const set = (key, value, apply) => {
      if (this._shown[key] === value) return;
      this._shown[key] = value;
      apply(value);
    };
    // Which part, and the time left in it.
    let phase;
    let left;
    if (this.state === "countdown") {
      phase = `Get ready… ${Math.max(1, COUNT_IN - Math.floor(this.clock))}`;
      left = this.hideFor;
    } else if (this.state === "over") {
      phase = this.winner === "hider" ? "The hider got away" : this.winner === "seekers" ? "Found!" : "Time's up";
      left = 0;
    } else if (!this.zone) {
      phase = this.you === "hider" ? "Hide!" : "Find the hider!";
      left = this.hideFor - this.t;
    } else {
      phase = this.you === "hider" ? "Get to the zone!" : "Stop them reaching the zone!";
      left = this.hideFor + this.runFor - this.t;
    }
    set("phase", phase, (t) => (ui.phase.textContent = t));
    set("clock", Math.ceil(Math.max(0, left)), (t) => (ui.clock.textContent = fmt(t)));
    set("bar", Math.round(this.bar * 100), (p) => (ui.bar.style.width = `${p}%`));
    // The radar line: the hider (seeking), or the nearest seeker (hiding).
    let text = "";
    let bearing = null;
    const marks = [];
    if (this.you === "seeker") {
      for (const a of this.ais) if (a.role === "seeker") marks.push({ x: a.body.x, z: a.body.z, colour: "#3f8cff", dot: true });
      const g = this.yourGuess;
      if (this.state !== "playing") text = "";
      else if (this.radarOff > 0) text = `Radar off · ${Math.ceil(this.radarOff)} s`;
      else if (g) {
        const d = Math.hypot(g.x - v.x, g.z - v.z);
        bearing = Math.atan2(g.x - v.x, g.z - v.z);
        text = g.r ? `Hider about ${this._far(d)} away` : this.pingLeft > 0 ? `Pinged! ${this._far(d)}` : `Right near! ${this._far(d)}`;
        marks.push(g.r ? { x: g.x, z: g.z, r: g.r, colour: "#ffc83d" } : { x: g.x, z: g.z, colour: "#ffc83d", dot: true });
      }
    } else {
      let best = null;
      let bestD = Infinity;
      for (const a of this.ais) {
        if (a.role !== "seeker") continue;
        marks.push({ x: a.body.x, z: a.body.z, colour: "#e2574c", dot: true });
        const d = Math.hypot(a.body.x - v.x, a.body.z - v.z);
        if (d < bestD) {
          bestD = d;
          best = a;
        }
      }
      if (this.zone) marks.push({ x: this.zone.x, z: this.zone.z, colour: "#ffc83d", dot: true });
      if (best && this.state === "playing") {
        bearing = Math.atan2(best.body.x - v.x, best.body.z - v.z);
        text = this.pingLeft > 0 ? `Spotted! Nearest seeker ${this._far(bestD)}` : `Nearest seeker ${this._far(bestD)}`;
      }
    }
    if (this.minimap.extra) this.minimap.extra.marks = marks;
    set("radar", text, (t) => (ui.radar.textContent = t));
    const turn = bearing === null ? null : Math.round(((bearing - v.heading) * 180) / Math.PI / 5) * 5;
    set("arrow", turn, (deg) => {
      ui.arrow.style.visibility = deg === null ? "hidden" : "visible";
      if (deg !== null) ui.arrow.style.transform = `rotate(${deg}deg)`;
    });
    // Your power button, and whether it's ready.
    const btn = this.powerBtn;
    if (btn) {
      const show = this.state === "playing";
      let label = "";
      let ready = false;
      if (show && this.you === "hider") {
        ready = this.shakeRest <= 0;
        label = ready ? "SHAKE OFF" : `SHAKE OFF ${Math.ceil(this.shakeRest)}`;
      } else if (show) {
        const h = this._hider();
        const rest = Math.max(this.youPingRest, this.radarOff);
        ready = rest <= 0 && Math.hypot(h.x - v.x, h.z - v.z) <= PING_RANGE;
        label = rest > 0 ? `PING ${Math.ceil(rest)}` : "PING";
      }
      set("power", `${show}|${label}|${ready}`, () => {
        btn.hidden = !show;
        btn.textContent = label;
        btn.classList.toggle("ready", ready);
      });
    }
  }
}
