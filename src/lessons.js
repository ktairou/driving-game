import { el } from "./raceUi.js";
import { clamp } from "./noise.js";
import { ROAD_HALF_WIDTH, ROAD_SAMPLE_STEP as STEP } from "./world/layout.js";
import { laneOffset } from "./world/motorway.js";
import { speedLimitAt } from "./world/trafficLights.js";
import { directions, inWords } from "./directions.js";
import { ALLOWED, FAULTS, GROUPS, LESSONS } from "./lessonList.js";
import { FACE, faultList, licence, stars } from "./lessonCards.js";
import { farWords, hush, speak } from "./voice.js";
import { StopBox, roofSign } from "./lessonProps.js";
import { moreSteps } from "./lessonMore.js";
import "./lessons.css";

// The driving school: a teacher who talks you through moving off, steering,
// junctions, roundabouts, motorways and parking, then a driving test with a
// licence for passing it. You drive; she talks (aloud, with the iPad's own
// voice, and in words on the screen), shows where to stop with a yellow box
// on the road, and counts what goes wrong (lessonList.js FAULTS).
//
// A lesson is a list of steps, done in order: { say, start(), update(dt) ->
// true when done, hint (said if it takes more than 9 seconds), free (off the
// road on purpose: the car park) }.

const TEACHER = "Maya";
const HOLD = 2.4; // seconds a message stays before a less pressing one replaces it
const AGAIN = 5; // seconds before the same fault counts again
const OFF_ROUTE = 45; // metres from the route before she finds another way
const PRAISE = ["Well done!", "Lovely turn.", "Nicely done.", "That's it, perfect.", "Great driving."];

export class Lessons {
  // hooks: { place(x, z, heading), toast, onStart(), guide(route, name) (null
  //   to clear), car() -> the car's model, ready() -> could a lesson start now,
  //   kinds: { load(id), release(ids) } (more kinds of vehicle),
  //   sky({ hour, weather }) -> puts it back }
  constructor({ scene, world, navigator, vehicle, traffic, lights, indicators, input, fuel, carParks, bigShops, stations, home, roadworks, beacons, settings, save, hooks }) {
    Object.assign(this, { scene, world, navigator, vehicle, traffic, lights, indicators, input, fuel, bigShops, stations, home, roadworks, beacons, settings, save, hooks });
    this.park = carParks.find((p) => p.name === "Kingsford") ?? carParks[0];
    this.lesson = null;
    this.step = null;
    this.steps = [];
    this.tidy = []; // (what to undo when the lesson ends)
    this.mark = new StopBox(scene, world);
    this.praised = 0;
    this.clock = 0;
    this.settings.lessons ??= {};
    this._buildUi();
  }

  get active() {
    return !!this.lesson;
  }

  // --- On screen ----------------------------------------------------------

  _buildUi() {
    const hud = document.getElementById("hud");
    this.card = el(
      "div",
      "lesson-card",
      `<span class="lesson-face">${FACE}</span>
       <span class="lesson-words"><b></b><span class="lesson-say"></span><span class="lesson-lane" hidden><i></i></span></span>
       <span class="lesson-faults" hidden></span>
       <button class="lesson-stop">Stop</button>`,
    );
    this.card.hidden = true;
    hud.appendChild(this.card);
    this.titleEl = this.card.querySelector("b");
    this.sayEl = this.card.querySelector(".lesson-say");
    this.laneEl = this.card.querySelector(".lesson-lane");
    this.faultEl = this.card.querySelector(".lesson-faults");
    this.card.querySelector(".lesson-stop").addEventListener("click", () => this.end());
    this.shout = el("div", "lesson-shout", "STOP!");
    this.shout.hidden = true;
    hud.appendChild(this.shout);

    // The list of lessons, and the card at the end: each closes with any of
    // its buttons, and one with a lesson's id starts it.
    const panel = (cls) => {
      const p = el("div", "panel", `<div class="panel-card ${cls}"></div>`);
      p.hidden = true;
      document.body.appendChild(p);
      p.addEventListener("click", (e) => {
        const b = e.target.closest("button");
        if (!b) return;
        p.hidden = true;
        if (b.dataset.id) this.start(b.dataset.id);
      });
      return p;
    };
    this.menu = panel("lesson-menu");
    this.result = panel("lesson-result");
  }

  open() {
    if (!this.hooks.ready()) {
      this.hooks.toast("Get in your car first");
      return;
    }
    const got = this.settings.lessons;
    const row = (l) => {
      const i = LESSONS.indexOf(l);
      const g = got[l.id];
      const done = l.test ? `<span class="lesson-pass">${g?.passed ? "Passed" : ""}</span>` : stars(g?.stars ?? 0);
      return `<button data-id="${l.id}" class="${l.test && !l.mock ? "test" : ""}"><span class="lesson-n">${l.test && !l.mock ? "L" : i + 1}</span><span class="lesson-name">${l.name}<small>${l.what}</small></span>${done}</button>`;
    };
    this.menu.firstElementChild.innerHTML = `
      <div class="lesson-head"><span class="lesson-face">${FACE}</span><div><h2>Driving school</h2><p class="note">${TEACHER} will teach you. There are ${LESSONS.length} lessons. Pick one.</p></div></div>
      ${got.test?.passed ? licence(got.test) : ""}
      ${GROUPS.map(([name, list]) => `<h3 class="lesson-group">${name}<small>${list.filter((l) => got[l.id]?.stars || got[l.id]?.passed).length} of ${list.length} done</small></h3><div class="lesson-list">${list.map(row).join("")}</div>`).join("")}
      <button class="close">Back to driving</button>`;
    this.menu.hidden = false;
  }

  // Says something: on the card, and aloud. A pressing one is said at once;
  // anything else waits for the last one to have had its time.
  say(text, now = false) {
    if (!text) return;
    if (!now && this.held > 0) {
      this.waiting = text;
      return;
    }
    this.waiting = null;
    this.held = Math.max(HOLD, text.length * 0.055);
    this.sayEl.textContent = text;
    this._speak(text);
  }

  _speak(text) {
    if (this.settings.sound) speak(text);
  }

  _praise() {
    this.say(PRAISE[this.praised++ % PRAISE.length]);
  }

  // A speed in words, in your units.
  _speed(kmh) {
    return this.settings.units === "mph" ? `${Math.round((kmh * 0.621371) / 5) * 5} miles an hour` : `${kmh} kilometres an hour`;
  }

  // And a distance, as you'd say it.
  distance(m) {
    return this.settings.units === "mph" ? `${Math.round(m * 1.0936)} yards` : `${Math.round(m)} metres`;
  }

  // --- Starting and ending --------------------------------------------------

  start(id) {
    const lesson = LESSONS.find((l) => l.id === id);
    if (!lesson) return;
    this.end();
    this.hooks.onStart();
    if (!this.fuel.auto && this.fuel.level < 0.5) this.fuel.level = 0.5; // (the school's treat)
    this.token = {}; // (this go at it)
    if (lesson.sky) this.tidy.push(this.hooks.sky(lesson.sky));
    const steps = lesson.more ? moreSteps(this, lesson) : lesson.park ? this._parkingSteps() : lesson.via ? this._routeSteps(lesson) : this._firstSteps(lesson);
    if (!steps) {
      this.hooks.toast("Couldn't set up this lesson");
      for (const undo of this.tidy.splice(0)) undo();
      return;
    }
    this.lesson = lesson;
    this.steps = steps;
    this.faults = [];
    this.last = {};
    this.timers = {};
    this.held = 0;
    this.waiting = null;
    this.still = 0;
    this.lastImpact = this.vehicle.impact;
    this.traffic.clearAround(this.vehicle.x, this.vehicle.z, 45);
    this.indicators.set(null);
    this.titleEl.textContent = lesson.name;
    this.faultEl.hidden = !lesson.test;
    this.faultEl.textContent = "0 faults";
    this.laneEl.hidden = !lesson.lane;
    this.card.hidden = false;
    this.signIn = 3; // (frames: once the car has been put in its new place)
    this._next();
  }

  // Ends it, whatever it was doing (also when you open the map and so on).
  end() {
    if (!this.lesson) return;
    this.lesson = this.step = null;
    this.steps = [];
    this.token = null;
    for (const undo of this.tidy.splice(0)) undo();
    this.card.hidden = true;
    this.shout.hidden = true;
    this.mark.show(null);
    this.sign?.dispose();
    this.sign = null;
    this.hooks.guide(null);
    hush();
  }

  _next() {
    this.step = this.steps.shift() ?? null;
    if (!this.step) {
      this._finish();
      return;
    }
    this.stepTime = 0;
    this.hinted = false;
    this.parkedFor = 0;
    this.retried = false;
    this.step.start?.();
    if (this.step.say) this.say(typeof this.step.say === "function" ? this.step.say() : this.step.say, true);
  }

  _finish() {
    const l = this.lesson;
    const n = this.faults.length;
    const got = (this.settings.lessons[l.id] ??= {});
    let head;
    let words;
    if (l.test) {
      const passed = n <= ALLOWED && !this.faults.some((f) => FAULTS[f].serious);
      if (passed && (!got.passed || n <= got.faults)) Object.assign(got, { passed: true, faults: n, on: new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) });
      words = passed ? (l.mock ? "Well done! You're nearly ready for the real test." : "Well done. Here is your driving licence.") : "Have a look at what went wrong, then try again.";
      head = passed ? `<h2>You passed!</h2>${l.mock ? "" : licence(got)}` : `<h2>Not this time</h2><p class="note">You can have ${ALLOWED} small faults, and no serious ones.</p>`;
    } else {
      const s = n === 0 ? 3 : n <= 2 ? 2 : 1;
      got.stars = Math.max(got.stars ?? 0, s);
      words = s === 3 ? "Perfect! Not a single mistake." : s === 2 ? "Well done! That was good driving." : "Good try! Have another go to get more stars.";
      head = `<h2>${l.name}</h2>${stars(s, true)}`;
    }
    this.save(this.settings);
    const next = LESSONS[LESSONS.indexOf(l) + 1];
    this.result.firstElementChild.innerHTML = `${head}
      <p class="lesson-verdict">${words}</p>
      ${faultList(this.faults)}
      <div class="race-buttons three"><button class="secondary">Leave</button><button class="secondary" data-id="${l.id}">Try again</button>${next ? `<button class="primary" data-id="${next.id}">${next.test && !next.mock ? "Take the test" : "Next lesson"}</button>` : ""}</div>`;
    this.end();
    this._speak(`${l.test ? (got.passed && n <= ALLOWED ? "You passed! " : "") : ""}${words}`);
    this.result.hidden = false;
  }

  // Something went wrong. (The same thing again straight away is the same mistake.)
  fault(kind) {
    if (!this.lesson || this.clock - (this.last[kind] ?? -99) < AGAIN) return;
    this.last[kind] = this.clock;
    this.faults.push(kind);
    this.faultEl.textContent = `${this.faults.length} fault${this.faults.length === 1 ? "" : "s"}`;
    this.say(FAULTS[kind].say, true);
  }

  // --- Every frame ------------------------------------------------------------

  update(dt) {
    if (!this.lesson) return;
    this.clock += dt;
    this.held -= dt;
    if (this.waiting && this.held <= 0) this.say(this.waiting);
    this.mark.update(dt, this.clock);
    if (this.signIn > 0 && --this.signIn === 0) this.sign = roofSign(this.scene, this.hooks.car(), this.vehicle.y);
    this._watch(dt);
    this.stepTime += dt;
    if (this.step.hint && !this.hinted && this.stepTime > 9) {
      this.hinted = true;
      if (!this.step.still || this.vehicle.speed < 2) this.say(this.step.hint);
    }
    if (this.step.update(dt)) this._next();
  }

  _keepsLeft(x, z) {
    return (this.world.islandAt(x, z)?.def.drive ?? "left") === "left";
  }

  // The rules that always count.
  _watch(dt) {
    const v = this.vehicle;
    if (v.impact > this.lastImpact + 0.12 && v.landings === this.landings) this.fault(v.impact > 0.45 ? "crash" : "bump");
    this.lastImpact = v.impact;
    this.landings = v.landings;
    if (this.step.free) return;
    const { road, index, dist } = this.world.network.nearest(v.x, v.z, v.y);
    const edge = Math.min(dist, this.world.getRoadDistance(v.x, v.z)) - ROAD_HALF_WIDTH; // (past the nearest road's edge, whichever it is; a bridge is off every island)
    const [px, pz] = road.points[index];
    const [tx, tz] = road.tangents[index];
    const along = Math.sin(v.heading) * tx + Math.cos(v.heading) * tz;
    const meeting = this.world.network.isNearMeeting(v.x, v.z, 34);
    const moving = v.forwardSpeed > 2;
    // (How far right of the middle you are, the way you're going.)
    const out = ((v.x - px) * tz - (v.z - pz) * tx) * Math.sign(along);
    const during = (name, on, long) => {
      this.timers[name] = on ? (this.timers[name] ?? 0) + dt : 0;
      if (this.timers[name] < long) return;
      this.timers[name] = 0;
      this.fault(name);
    };
    during("side", moving && !meeting && !road.style && Math.abs(along) > 0.7 && (this._keepsLeft(v.x, v.z) ? out > 1.3 : out < -1.3), 1.2);
    during("road", moving && !meeting && edge > 1.2, 0.8);
    const l = this.lesson;
    const most = l.top ?? (l.limits ? speedLimitAt(v.x, v.z) : Infinity);
    during("speeding", v.speed * 3.6 > most * 1.12 + 2, 2.5);
    during("ring", moving && !!road.ring && Math.abs(along) > 0.7 && along * road.oneWay < 0 && dist < 7, 1);
  }

  // (main.js, when you go through a red light.)
  ranRed() {
    this.fault("red");
  }

  // The middle of the lane at a road sample, going `dir` along it.
  _laneSpot(road, i, dir) {
    const [x, z] = road.points[i];
    const [tx, tz] = road.tangents[i];
    const off = laneOffset(road, i) * (this._keepsLeft(x, z) ? -1 : 1) * dir;
    return { x: x + tz * off, z: z - tx * off, y: road.heights[i], yaw: Math.atan2(tx * dir, tz * dir) };
  }

  _road(id) {
    return this.world.network.roads.find((r) => r.id === id);
  }

  // --- The first lesson ---------------------------------------------------------

  _firstSteps({ at: [id, i, dir] }) {
    const road = this._road(id);
    const v = this.vehicle;
    const spot = this._laneSpot(road, i, dir);
    this.hooks.place(spot.x, spot.z, spot.yaw);
    let looked = 0;
    let fast = 0;
    let from = null;
    return [
      { say: `Hello! I'm ${TEACHER}, your driving teacher. First, check behind you. Hold the LOOK BACK button.`, hint: "Hold down LOOK BACK, so you can see behind the car.", update: (dt) => (looked += this.input().lookBack ? dt : 0) > 0.5 },
      { say: "Good, it's clear. Now signal right, so others know we're moving off.", hint: "Tap the right arrow at the top of the screen.", update: () => this.indicators.side === "right" },
      { say: "Lovely. Now press GAS gently and pull away.", hint: "Press the GAS pedal.", update: () => v.forwardSpeed > 3 },
      {
        say: () => `That's it! See the yellow box? Keep to about ${this._speed(50)}, then stop inside it.`,
        start: () => {
          this.indicators.set(null);
          this.mark.show({ ...this._laneSpot(road, i + dir * 80, dir), length: 9, width: 3.2 });
        },
        update: () => this._stopInBox(),
      },
      {
        say: "Now an emergency stop. Drive off and speed up. When I shout stop, brake as hard as you can!",
        hint: "Press GAS and speed up.",
        start: () => this.mark.show(null),
        update: (dt) => (fast += v.forwardSpeed > 12.5 ? dt : 0) > 1.1,
      },
      {
        say: "Stop!",
        start: () => {
          this.shout.hidden = false;
          from = [v.x, v.z];
        },
        update: () => {
          if (v.speed > 0.3) return false;
          this.shout.hidden = true;
          const far = Math.hypot(v.x - from[0], v.z - from[1]);
          if (far >= 45) this.faults.push("stop");
          const how = far < 26 ? "Wow, that was quick!" : far < 45 ? "Good stop!" : "We stopped, but brake sooner next time.";
          this.say(`${how} It took us ${this.distance(far)} to stop. That's why we leave a gap to the car in front.`, true);
          return true;
        },
      },
      { update: () => this.stepTime > 5.5 },
    ];
  }

  // Stopping in the yellow box: true once stopped in it (or past it, a fault).
  _stopInBox() {
    if (this.vehicle.speed > 0.4) return false;
    const { along, across } = this.mark.place(this.vehicle);
    const half = this.mark.box.length / 2;
    if (Math.abs(across) > 14 || along < -half || along > 60) return false;
    if (along > half) this.fault("stop");
    return true;
  }

  // --- Lessons along a route ------------------------------------------------

  _spot(s) {
    if (s === "park") return [this.park.ox, this.park.oz];
    return typeof s[0] === "string" ? this._road(s[0]).points[s[1]] : s;
  }

  _route(spots) {
    const points = [];
    for (let k = 0; k + 1 < spots.length; k++) {
      const leg = this.navigator.route(...spots[k], ...spots[k + 1]);
      if (!leg) return null;
      if (points.length) leg.points.shift();
      points.push(...leg.points);
    }
    return { points, length: points.length * STEP };
  }

  // The middle of your lane at a point of the route.
  _lanePoint(i) {
    const pts = this.route.points;
    const p = pts[i];
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    const tx = (b.x - a.x) / l;
    const tz = (b.z - a.z) / l;
    const off = p.lane * (this._keepsLeft(p.x, p.z) ? -1 : 1);
    return { x: p.x + tz * off, z: p.z - tx * off, y: p.y, yaw: Math.atan2(tx, tz), tx, tz };
  }

  _routeSteps(lesson) {
    this.spots = lesson.via.map((s) => this._spot(s));
    this.route = this._route(this.spots);
    if (!this.route) return null;
    const a = this._lanePoint(3);
    this.hooks.place(a.x, a.z, a.yaw);
    const steps = [{ say: lesson.intro, start: () => this._takeRoute(), update: (dt) => this._drive(dt) }];
    if (lesson.via[lesson.via.length - 1] === "park") {
      steps.push({
        free: true,
        say: "Now turn into the car park, and park in the yellow bay.",
        hint: "Drive into the yellow bay and stop.",
        start: () => {
          this.hooks.guide(null);
          this.mark.show({ ...this._freeBay(3), length: 5.4, width: 2.6 });
        },
        update: (dt) => this._parked(dt, false),
      });
    }
    return steps;
  }

  _takeRoute() {
    this.list = directions(this.route);
    this.progress = 0;
    this.offFor = 0;
    this.red = false;
    this.hooks.guide(this.route, this.lesson.name);
    if (!this.lesson.test && !this.lesson.alone) this.mark.show({ ...this._lanePoint(this.route.points.length - 4), length: 9, width: 3.2 });
  }

  _drive(dt) {
    const v = this.vehicle;
    const pts = this.route.points;
    const coach = !this.lesson.test && !this.lesson.alone;
    // Where you are along it.
    let bestD = Infinity;
    const from = this.progress;
    for (let i = from; i < Math.min(pts.length, from + 60); i++) {
      const d = (pts[i].x - v.x) ** 2 + (pts[i].z - v.z) ** 2;
      if (d < bestD) {
        bestD = d;
        this.progress = i;
      }
    }

    // Off it: another way to the end.
    this.offFor = bestD > OFF_ROUTE * OFF_ROUTE ? this.offFor + dt : 0;
    if (this.offFor > 1) {
      this.offFor = 0;
      const fresh = this._route([[v.x, v.z], this.spots[this.spots.length - 1]]);
      if (fresh) {
        this.route = fresh;
        this._takeRoute();
        this.fault("missed");
      }
      return false;
    }

    const red = this.lights.stopAhead(v.x, v.z, v.heading, v.speed) < 70;
    if (red && !this.red && coach) this.say("The light is red. Stop before the white line.", true);
    else if (!red && this.red && coach && v.speed < 2) this.say("Green light. Off we go!", true);
    this.red = red;

    this._directions(coach);
    if (this.lesson.lane) this._lane(dt);

    // Waiting about.
    this.still = v.speed < 0.5 && !red ? this.still + dt : 0;
    if (this.still > 10 && coach) {
      this.still = 0;
      this.say("When it's clear, press GAS to go.");
    }
    const left = (pts.length - 1 - this.progress) * STEP;
    return coach ? left < 60 && this._stopInBox() : left < 45;
  }

  // Says the way in good time, and checks each turn: signalled, and slowly.
  // (In the test she only says the way.)
  _directions(coach) {
    const v = this.vehicle;
    const at = this.progress;
    const signal = this.indicators.side;
    if (at < 6 && v.speed < 2 && this.held > 0) return; // (the hello first)
    for (let k = 0; k < this.list.length; k++) {
      const d = this.list[k];
      if (d.past) continue;
      const m = (d.at - at) * STEP;
      const need = d.type === "arrive" ? "" : d.side;
      const slowly = d.type === "turn" || d.type === "roundabout" || d.type === "slip";
      if (!d.told && m < clamp(v.speed * 10, 120, 300)) {
        d.told = true;
        const words = inWords(d);
        if (d.type === "arrive") {
          if (coach) this.say("Nearly there. Stop in the yellow box ahead.");
        } else if (d.type === "join") this.say(coach ? `Speed up! Aim for ${this._speed(100)}, signal ${need}, and move over.` : "Join the motorway.", true);
        else if (d.type === "exit") this.say(`${d.number ? `Leave at junction ${d.number}` : "Take the next exit"}.${coach ? ` Signal ${need}.` : ""}`, true);
        else this.say(m > 60 ? `In ${farWords(m, this.settings.units)}, ${words}.` : `${words[0].toUpperCase()}${words.slice(1)}.`, true);
      }
      if (need && m < 130 && signal === need) d.signalled = true;
      if (coach && need && d.told && !d.signalled && !d.nudged && m < clamp(v.speed * 5, 35, 110) && m > 4) {
        d.nudged = true;
        this.say(`Signal ${need} now.`, true);
      } else if (coach && slowly && !d.slowed && m < 45 && m > 6 && v.speed > 13) {
        d.slowed = true;
        this.say("Slow down for the turn.", true);
      }
      if (m > 0) break; // (the ones after it can wait)
      if (!d.checked) {
        d.checked = true;
        if (need && !d.signalled) this.fault("signal");
        else if (slowly && v.speed > 15) this.fault("fast");
        else if (d.type === "join" && v.speed < 17) this.fault("slow");
        else if (coach && d.type === "join") this.say("Well done! We're on the motorway.");
        else if (coach && need && d.type !== "roundabout") this._praise();
      }
      if (d.type === "roundabout" && at < d.end) {
        // Going round: signal to leave, as you come up to your exit.
        const out = this._keepsLeft(v.x, v.z) ? "left" : "right";
        if (coach && !d.leave && (d.end - at) * STEP < 34) {
          d.leave = true;
          this.say(signal === out ? "This is our exit." : `Signal ${out}, and take this exit.`, true);
        }
        break;
      }
      d.past = true;
    }
  }

  // How well you keep to the middle of your lane.
  _lane(dt) {
    const p = this._lanePoint(this.progress);
    const off = (this.vehicle.x - p.x) * p.tz - (this.vehicle.z - p.z) * p.tx;
    this.laneEl.firstElementChild.style.left = `${50 + clamp(off / 2.6, -1, 1) * 44}%`;
    this.timers.lane = Math.abs(off) > 2 && this.vehicle.speed > 3 && this.progress > 12 ? (this.timers.lane ?? 0) + dt : 0;
    if (this.timers.lane > 1.4) {
      this.timers.lane = 0;
      this.fault("lane");
    }
  }

  // --- Parking ------------------------------------------------------------------

  // The bay nearest the i-th in the car park's first row with empty ones
  // either side.
  _freeBay(i, park = this.park) {
    const bays = park.bays;
    const free = (k) => bays[k] && !this.traffic.cars.some((c) => Math.hypot(c.x - bays[k].x, c.z - bays[k].z) < 2.2);
    for (let d = 0; d < 9; d++) for (const k of [i + d, i - d]) if (k > 0 && k < Math.min(10, bays.length - 1) && free(k) && free(k - 1) && free(k + 1)) return bays[k];
    return bays[i];
  }

  _parkingSteps() {
    const p = this.park;
    // (On the way in, along the first row of bays.)
    const [x, z] = p.at(-18, ROAD_HALF_WIDTH + 4);
    this.hooks.place(x, z, Math.atan2(p.tx, p.tz));
    const one = this._freeBay(3);
    const two = this._freeBay(8);
    return [
      {
        free: true,
        say: "Let's park! Drive slowly, then turn into the yellow bay. Stop when you're all the way in.",
        hint: "Go very slowly. Turn the wheel a lot, then straighten up.",
        start: () => this.mark.show({ ...one, length: 5.4, width: 2.6 }),
        update: (dt) => this._parked(dt, false),
      },
      {
        free: true,
        say: "Parked! Now the clever one: backwards. Reverse out, drive just past the next yellow bay, then press REVERSE and back into it.",
        hint: "The picture from the back camera helps you. Little turns of the wheel.",
        start: () => this.mark.show({ ...two, yaw: two.yaw + Math.PI, length: 5.4, width: 2.6 }),
        update: (dt) => this._parked(dt, true),
      },
    ];
  }

  // Stopped in the bay (reversed in, if it has to be)? If it isn't straight,
  // you get one more go at it, then it's a fault. (`slack`: not so strict.)
  _parked(dt, backwards, slack = 1) {
    const { along, across, turned } = this.mark.place(this.vehicle);
    const inside = Math.abs(along) < 1.5 * slack && Math.abs(across) < 1.25;
    this.parkedFor = inside && this.vehicle.speed < 0.15 ? this.parkedFor + dt : Math.min(0, this.parkedFor);
    if (this.parkedFor < 0.8) return false;
    this.parkedFor = -5;
    const a = Math.abs(turned);
    if (backwards && a > Math.PI / 2) {
      this.say("You're in, but facing the wrong way. Drive out and back in.", true);
      return false;
    }
    const straight = Math.min(a, Math.PI - a) < 0.16 * slack && Math.abs(across) < 0.55 * slack && Math.abs(along) < 0.9 * slack;
    if (straight) return true;
    if (!this.retried) {
      this.retried = true;
      this.say("Nearly! Try again to get it straight in the middle.", true);
      return false;
    }
    this.faults.push("bay");
    return true;
  }
}
