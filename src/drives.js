// Your drives, remembered for the TVs at home ("My drives" plays them back
// as a moving map). A drive is where the car went from when you set off
// until you get out (or are taken somewhere else by the map). Kept on the
// iPad between games: the last few, each thinned to a point every 15 m or so.

const KEY = "drives-v1";
const KEEP = 6; // drives remembered
const STEP = 15; // metres between points
const MAX_POINTS = 1200; // more than this and every other one goes
const JUMP = 150; // moved further than this between frames: taken somewhere, not driven
const PARKED = 30; // seconds out of the car before a drive counts as over
const MIN_KM = 0.2; // shorter than this isn't worth showing

class DriveLog {
  constructor() {
    this.done = [];
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) || "[]");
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

  // Each frame: where the car is, and whether you're driving it.
  update(dt, x, z, driving) {
    const jumped = this.lastX !== null && Math.hypot(x - this.lastX, z - this.lastZ) > JUMP;
    this.lastX = x;
    this.lastZ = z;
    if (jumped) this._end();
    if (!driving) {
      if (this.cur && (this.idle += dt) > PARKED) this._end();
    } else {
      this.idle = 0;
      if (!this.cur) this.cur = { start: Date.now(), km: 0, pts: [[Math.round(x), Math.round(z)]] };
      const pts = this.cur.pts;
      const [lx, lz] = pts[pts.length - 1];
      const d = Math.hypot(x - lx, z - lz);
      if (d >= STEP) {
        pts.push([Math.round(x), Math.round(z)]);
        this.cur.km += d / 1000;
        if (pts.length > MAX_POINTS) this.cur.pts = pts.filter((_, i) => i % 2 === 0 || i === pts.length - 1);
      }
    }
    if ((this.saveIn -= dt) <= 0) this._save();
  }

  _end() {
    if (this.cur && this.cur.km >= MIN_KM && this.cur.pts.length > 1) {
      this.cur.km = Math.round(this.cur.km * 10) / 10;
      this.done = [this.cur, ...this.done].slice(0, KEEP);
    }
    this.cur = null;
    this.idle = 0;
    this._save();
  }

  _save() {
    this.saveIn = 20;
    try {
      const list = this.list().map((d) => ({ start: d.start, km: Math.round(d.km * 10) / 10, pts: d.pts }));
      localStorage.setItem(KEY, JSON.stringify(list.slice(0, KEEP)));
    } catch {
      // (Storage full or turned off: they just aren't kept.)
    }
  }
}

export const driveLog = new DriveLog();
