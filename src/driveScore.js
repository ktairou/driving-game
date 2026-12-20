import { el } from "./raceUi.js";
import { clamp } from "./noise.js";
import { DrivingRules } from "./drivingRules.js";
import { faultList, stars } from "./lessonCards.js";
import { speedLimitAt } from "./world/trafficLights.js";
import { atHome } from "./world/home.js";
import { speak } from "./voice.js";
import "./driveScore.css";

// Your drive score: from driving off your drive at home until you're parked
// back on it, how well you drove, out of 100. A card comes up when you stop:
// the score, what went well, and what to work on. The mistakes are the
// driving teacher's (drivingRules.js). What the self-driving does isn't
// yours, so it doesn't count, and nor do races and lessons.

const AWAY = 24; // metres from your parking spot: you've set off
const MIN_KM = 0.4; // of your own driving; less than this isn't a drive
const AGAIN = 5; // seconds before the same mistake counts again
const JUMP = 60; // moved further than this in a frame: taken there, not driven
const HARD = 8.5; // m/s2: braking harder than this...
const HARD_FOR = 0.35; // ...for this long is jerky
const KEEP = 5; // scores remembered
// What each mistake costs, on a short drive. (A long one has more chances to
// go wrong, so each costs less.)
const COST = { red: 15, crash: 12, ring: 10, side: 6, bump: 5, speeding: 5, road: 3, hard: 2 };
const EASY_KM = 2;
// What went well, for the mistakes you didn't make.
const GOOD = [
  [["crash", "bump"], "No bumps at all"],
  [["red"], "Never jumped a red light"],
  [["speeding"], "Kept to the speed limit"],
  [["side", "ring"], "Stayed on the right side of the road"],
  [["hard"], "Smooth, gentle braking"],
];

export function scoreOf(faults, km) {
  const ease = 1 / Math.sqrt(Math.max(1, km / EASY_KM));
  return Math.round(clamp(100 - faults.reduce((sum, f) => sum + (COST[f] ?? 3), 0) * ease, 0, 100));
}

export class DriveScore {
  // `busy()`: a race, a lesson or flying is on; `self()`: the self-driving
  // has the wheel; `panelOpen()`: something else is on the screen.
  constructor({ world, vehicle, home, settings, save, busy, self, panelOpen, toast }) {
    Object.assign(this, { world, vehicle, home, settings, save, busy, self, panelOpen, toast });
    this.trip = null;
    this.clock = 0;
    this.x = vehicle.x;
    this.z = vehicle.z;
    this.rules = new DrivingRules({ world, vehicle, fault: (kind) => this.fault(kind) });
    this.fine = (x, z) => this._fine(x, z);
    this.panel = el("div", "panel", `<div class="panel-card drive-score"></div>`);
    this.panel.hidden = true;
    document.body.appendChild(this.panel);
    this.panel.addEventListener("click", (e) => {
      if (e.target.closest("button")) this.panel.hidden = true;
    });
  }

  fault(kind) {
    const t = this.trip;
    if (!t || this.clock - (t.last[kind] ?? -99) < AGAIN) return;
    t.last[kind] = this.clock;
    t.faults.push(kind);
  }

  // Off the road where you're meant to drive: car parks, fuel stations,
  // drives, the forest tracks, the country lanes and the alleys.
  _fine(x, z) {
    if (this.world.surface.pad(x, z, this.vehicle.y, 1.5, -Infinity) > -Infinity) return true;
    if (this.world.alleys.some((a) => Math.abs(x - a.x) < 5 && (z - a.z0) * (z - a.z1) < 60)) return true;
    return [...this.world.forests, ...this.world.lanes].some((f) => f.line.some((p) => Math.abs(p.x - x) < 14 && Math.abs(p.z - z) < 14));
  }

  // Each frame; `driving`: you're in the car.
  update(dt, driving) {
    this.clock += dt;
    const v = this.vehicle;
    const moved = Math.hypot(v.x - this.x, v.z - this.z);
    this.x = v.x;
    this.z = v.z;
    const near = atHome(this.home, v.x, v.z);
    // Taken home by the map or the garage, not driven: no score for that.
    if (moved > JUMP) {
      if (near) this.trip = null;
      this.rules.reset();
      return;
    }
    if (near) this.ready = true;
    if (!driving || this.busy()) {
      this.rules.reset();
      return;
    }
    if (!this.trip) {
      const d = Math.hypot(v.x - this.home.park.x, v.z - this.home.park.z);
      if (d > 200) this.ready = false;
      if (!this.ready || d < AWAY) return;
      this.ready = false;
      this.trip = { faults: [], last: {}, km: 0, selfKm: 0, time: 0, hard: 0, speed: v.forwardSpeed, stopped: 0 };
      this.rules.reset();
      this.toast("Your drive score has started. Drive back home to see it!");
      return;
    }
    const t = this.trip;
    if (near && v.speed < 0.3) {
      t.stopped += dt;
      if (t.stopped > 0.7 && !this.panelOpen()) this._finish();
      return;
    }
    t.stopped = 0;
    t.time += dt;
    if (this.self()) {
      t.selfKm += moved / 1000;
      t.speed = v.forwardSpeed;
      t.hard = 0;
      this.rules.reset();
      return;
    }
    t.km += moved / 1000;
    // (The road home counts as road; your own drive is a place to be slow on.)
    this.rules.watch(dt, { most: speedLimitAt(v.x, v.z), allowed: this.fine, free: near });
    const slowing = dt > 0 ? (t.speed - v.forwardSpeed) / dt : 0;
    t.speed = v.forwardSpeed;
    t.hard = slowing > HARD && v.forwardSpeed > 3 && v.impact < 0.05 ? t.hard + dt : 0;
    if (t.hard > HARD_FOR) {
      t.hard = -1;
      this.fault("hard");
    }
  }

  // (main.js, when you go through a red light.)
  ranRed() {
    if (!this.self()) this.fault("red");
  }

  _finish() {
    const t = this.trip;
    this.trip = null;
    const miles = this.settings.units === "mph";
    const far = (km) => (miles ? `${(km * 0.621371).toFixed(1)} miles` : `${km.toFixed(1)} km`);
    if (t.km < MIN_KM) {
      if (t.selfKm > MIN_KM) this.toast("Home again! The car drove itself, so there's no score this time.");
      return;
    }
    const score = scoreOf(t.faults, t.km);
    const kept = (this.settings.driveScores ??= { best: 0, last: [] });
    const best = score > kept.best;
    const first = !kept.last.length;
    kept.best = Math.max(kept.best, score);
    const before = kept.last.slice(-KEEP + 1);
    kept.last = [...before, score];
    this.save(this.settings);
    const words = score === 100 ? "Perfect! Not a single mistake." : score >= 90 ? "Brilliant driving!" : score >= 75 ? "Well done! That was good driving." : score >= 50 ? "Not bad. A bit more care next time." : "Have another go, and take your time.";
    const made = new Set(t.faults);
    const good = GOOD.filter(([kinds]) => !kinds.some((k) => made.has(k))).map(([, text]) => text);
    const minutes = Math.floor(t.time / 60);
    const took = minutes ? `${minutes} min` : `${Math.round(t.time)} sec`;
    const n = score >= 90 ? 3 : score >= 70 ? 2 : score >= 40 ? 1 : 0;
    const colour = score >= 75 ? "#3fdc7f" : score >= 50 ? "#ffc93c" : "#ff7a6b";
    const round = 2 * Math.PI * 52;
    this.panel.firstElementChild.innerHTML = `<h2>Welcome home!</h2>
      <div class="drive-top">
        <svg viewBox="0 0 120 120" role="img" aria-label="${score} out of 100">
          <circle cx="60" cy="60" r="52" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="11"/>
          <circle cx="60" cy="60" r="52" fill="none" stroke="${colour}" stroke-width="11" stroke-linecap="round" stroke-dasharray="${(round * score) / 100} ${round}" transform="rotate(-90 60 60)"/>
          <text x="60" y="66" text-anchor="middle">${score}</text><text class="of" x="60" y="84" text-anchor="middle">out of 100</text>
        </svg>
        <div>${stars(n, true)}<p>${words}</p>${best && !first ? `<p class="drive-best">Your best score yet!</p>` : `<p class="note">Best: ${kept.best}</p>`}</div>
      </div>
      <div class="drive-facts"><span>You drove<b>${far(t.km)}</b></span><span>It took<b>${took}</b></span>${before.length ? `<span>Last time<b>${before[before.length - 1]}</b></span>` : ""}</div>
      ${good.length ? `<h3>What went well</h3><ul class="drive-good">${good.map((g) => `<li>${g}</li>`).join("")}</ul>` : ""}
      ${t.faults.length ? `<h3>What to work on</h3>${faultList(t.faults)}` : ""}
      ${t.selfKm > 0.1 ? `<p class="note">The car drove itself for ${far(t.selfKm)}. That part doesn't count.</p>` : ""}
      <div class="race-buttons"><button class="primary">Done</button></div>`;
    this.panel.hidden = false;
    if (this.settings.sound) speak(`Welcome home! You scored ${score} out of 100. ${words}`);
  }
}
