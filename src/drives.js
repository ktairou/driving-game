// Your drives, remembered for the TVs at home ("My drives" plays them back:
// your car driving the route again in the world, replay.js). A drive is
// where the car went from when you set off until you get out (or are taken
// somewhere else by the map). Kept on the iPad between games: the last few.
//
// Each drive keeps two things:
// - pts: a point every 15 m or so, for the maps (the study's computer, and
//   the little map on the replay);
// - s: where the car was, which way it faced and how fast it went, twice a
//   second, for the replay: [t, x, z, y, heading, speed] packed as whole
//   numbers (tenths of a second, tenths of a metre, thousandths of a radian,
//   tenths of a metre a second). Long waits standing still are cut short.
// (Drives saved before the replay was 3D have only pts: they're replayed at a
// steady speed along the route.)

const KEY = "drives-v2";
const OLD_KEY = "drives-v1";
const KEEP = 6; // drives remembered
const STEP = 15; // metres between map points
const MAX_POINTS = 1200; // more than this and every other one goes
const SAMPLE = 0.5; // seconds between replay samples
const MAX_SAMPLES = 2400; // (20 minutes) more than this and every other one goes
const STILL_KEEP = 3; // seconds of standing still kept; the rest of a wait is cut
const JUMP = 150; // moved further than this between frames: taken somewhere, not driven
const PARKED = 30; // seconds out of the car before a drive counts as over
const MIN_KM = 0.2; // shorter than this isn't worth showing

class DriveLog {
  constructor() {
    this.done = [];
    try {
      let saved = JSON.parse(localStorage.getItem(KEY) || "null");
      if (!Array.isArray(saved)) saved = JSON.parse(localStorage.getItem(OLD_KEY) || "[]");
      if (Array.isArray(saved)) this.done = saved.filter((d) => d && Array.isArray(d.pts) && d.pts.length > 1).slice(0, KEEP);
    } catch {
      this.done = [];
    }
    this.cur = null;
    this.idle = 0;
    this.saveIn = 20;
    this.lastX = null;
    this.lastZ = null;
  }

  // Newest first, the one going on now included.
  list() {
    return this.cur && this.cur.km >= MIN_KM ? [this.cur, ...this.done] : this.done;
  }

  totalKm() {
    return this.list().reduce((s, d) => s + d.km, 0);
  }

  // Each frame: where the car is, and whether you're driving it. `car` (the
  // vehicle: its height, heading and speed) for the replay.
  update(dt, x, z, driving, car = null) {
    const jumped = this.lastX !== null && Math.hypot(x - this.lastX, z - this.lastZ) > JUMP;
    this.lastX = x;
    this.lastZ = z;
    if (jumped) this._end();
    if (!driving) {
      if (this.cur && (this.idle += dt) > PARKED) this._end();
    } else {
      this.idle = 0;
      if (!this.cur) this.cur = { start: Date.now(), km: 0, pts: [[Math.round(x), Math.round(z)]], s: [], clock: 0, still: 0, due: 0 };
      const cur = this.cur;
      const pts = cur.pts;
      const [lx, lz] = pts[pts.length - 1];
      const d = Math.hypot(x - lx, z - lz);
      if (d >= STEP) {
        pts.push([Math.round(x), Math.round(z)]);
        cur.km += d / 1000;
        if (pts.length > MAX_POINTS) cur.pts = pts.filter((_, i) => i % 2 === 0 || i === pts.length - 1);
      }
      if (car) this._sample(dt, x, z, car);
    }
    if ((this.saveIn -= dt) <= 0) this._save();
  }

  _sample(dt, x, z, car) {
    const cur = this.cur;
    const speed = Math.abs(car.speed ?? 0);
    cur.still = speed < 0.3 ? cur.still + dt : 0;
    // (Standing still a long while, at lights or parked with the engine on:
    // the replay's clock stops, so it doesn't sit there too.)
    if (cur.still > STILL_KEEP) return;
    cur.clock += dt;
    if ((cur.due -= dt) > 0) return;
    cur.due = SAMPLE;
    cur.s.push([Math.round(cur.clock * 10), Math.round(x * 10), Math.round(z * 10), Math.round((car.y ?? 0) * 10), Math.round((car.heading ?? 0) * 1000), Math.round(speed * 10)]);
    if (cur.s.length > MAX_SAMPLES) cur.s = cur.s.filter((_, i) => i % 2 === 0 || i === cur.s.length - 1);
  }

  _end() {
    const cur = this.cur;
    if (cur && cur.km >= MIN_KM && cur.pts.length > 1) {
      cur.km = Math.round(cur.km * 10) / 10;
      this.done = [this._pack(cur), ...this.done].slice(0, KEEP);
    }
    this.cur = null;
    this.idle = 0;
    this._save();
  }

  _pack(d) {
    const out = { start: d.start, km: Math.round(d.km * 10) / 10, pts: d.pts };
    if (d.s?.length > 1) out.s = d.s;
    return out;
  }

  _save() {
    this.saveIn = 20;
    try {
      localStorage.setItem(KEY, JSON.stringify(this.list().slice(0, KEEP).map((d) => this._pack(d))));
    } catch {
      // (Storage full or turned off: they just aren't kept.)
    }
  }
}

export const driveLog = new DriveLog();
