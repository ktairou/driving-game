import { mulberry32 } from "./noise.js";

// Every real car in the garage takes its turn in the traffic. Only so many
// kinds of them are on the roads at once (`realKinds` in quality.js): each
// costs graphics memory and draw calls, and an iPad closes the page if its
// memory runs out. So every SWAP seconds the one loaded longest goes (once
// none of it is in sight) and the next in line comes, until all have been
// round. Cars out of sight change kind now and then too, so the mix on the
// roads keeps up. The game's own plain kinds (TRAFFIC_MIX in traffic.js)
// stay throughout.
//
// Kinds are loaded and let go through hooks from main.js (the same loader
// races and the road service use), and never while one of those is on:
// they hold kinds of their own, and may borrow these.

const SWAP = 45; // seconds between one kind going and the next coming
const MIX = 2; // seconds between one car out of sight changing kind
const GIVE_UP = 90; // a kind still in sight this long after it was due to go stays for now
const TRIES = 3; // kinds tried in turn when one fails to load
// How common each class of car is on the roads (times REAL_WEIGHT; the
// plain kinds weigh 0.6 to 3): everyday cars often, hypercars now and then.
const CLASS_WEIGHT = { Everyday: 1, "Hot hatch": 0.8, EV: 0.8, "SUV/Truck": 0.8, Luxury: 0.6, Sports: 0.5, JDM: 0.5, Muscle: 0.5, Classic: 0.4, Supercar: 0.35, Hypercar: 0.2 };
const REAL_WEIGHT = 2;

export class TrafficRotation {
  // cars: the garage's real cars ({ model, class }); slots: how many kinds at once.
  // (Its own random numbers, so the traffic's own stay as they were.)
  constructor(cars, slots, seed = Math.floor(Math.random() * 2 ** 31)) {
    this.rand = mulberry32(seed);
    // The order they come in, different every time the game starts.
    this.queue = cars.map((g) => ({ id: g.model, weight: REAL_WEIGHT * (CLASS_WEIGHT[g.class] ?? 0.5) }));
    for (let i = this.queue.length - 1; i > 0; i--) {
      const j = Math.floor(this.rand() * (i + 1));
      [this.queue[i], this.queue[j]] = [this.queue[j], this.queue[i]];
    }
    this.slots = Math.max(0, Math.min(slots, this.queue.length));
    this.next = this.slots;
    this.owned = new Map(); // id -> { age } (seconds on the roads)
    this.timer = SWAP;
    this.mixTimer = MIX;
    this.retiring = null; // { id, type, weight, waited }: the kind on its way out
    this.loading = false;
    this.swaps = 0;
    this.at = { x: 0, z: 0 };
  }

  // The first ones, loaded with the rest of the traffic at the start.
  first() {
    return this.queue.slice(0, this.slots).map((k) => ({ id: k.id, weight: k.weight, parked: true }));
  }

  // hooks: { load(id) -> Promise of the id it got ("gt" if it failed),
  //          drop(id): let that kind go (none of it is on the roads),
  //          busy() -> whether a race or the road service is on }
  start(traffic, hooks) {
    this.traffic = traffic;
    this.hooks = hooks;
    for (const k of this.queue.slice(0, this.slots)) if (traffic.type(k.id)) this.owned.set(k.id, { age: 0 });
  }

  owns(id) {
    return this.owned.has(id);
  }

  // Whether a car may change kind now: an ordinary one, out of sight.
  _free(car) {
    return !car.racing && !car.rescue && !car.abandoned && !car.gold && this.traffic.hidden(car, this.at.x, this.at.z);
  }

  // (cx, cz: where the camera is.)
  update(dt, cx, cz) {
    const t = this.traffic;
    if (!t || !this.slots) return;
    this.at.x = cx;
    this.at.z = cz;
    for (const o of this.owned.values()) o.age += dt;
    // Now and then a car out of sight changes kind (each kind as likely as its weight).
    if ((this.mixTimer -= dt) <= 0) {
      this.mixTimer = MIX;
      for (let tries = 0; tries < 8 && t.cars.length; tries++) {
        const car = t.cars[Math.floor(this.rand() * t.cars.length)];
        if (this._free(car)) {
          t.retype(car, null, this.rand);
          break;
        }
      }
    }
    const busy = this.hooks.busy();
    // A kind on its way out: its cars change kind as they go out of sight,
    // and once none is left it goes and the next comes.
    const r = this.retiring;
    if (r) {
      r.waited += dt;
      let left = 0;
      for (const car of t.cars) {
        if (car.type !== r.type) continue;
        if (this._free(car)) t.retype(car, null, this.rand);
        else left++;
      }
      if (!left && !busy) {
        this.retiring = null;
        this.owned.delete(r.id);
        this.hooks.drop(r.id);
        this.swaps++;
        this._loadNext();
      } else if (r.waited > GIVE_UP) {
        // (Still in sight: parked beside you, say. It stays for now.)
        r.type.weight = r.weight;
        this.retiring = null;
      }
      return;
    }
    if (this.loading || busy || (this.timer -= dt) > 0) return;
    this.timer = SWAP;
    // (One that failed to load leaves a gap: the next fills it.)
    if (this.owned.size < this.slots) {
      this._loadNext();
      return;
    }
    // The one on the roads longest goes; one with none of it in sight if there is one.
    const inSight = (type) => t.cars.some((c) => c.type === type && !t.hidden(c, cx, cz));
    const order = [...this.owned.entries()].sort((a, b) => b[1].age - a[1].age).map(([id]) => id);
    const id = order.find((k) => !inSight(t.type(k))) ?? order[0];
    const type = t.type(id);
    if (!type) {
      this.owned.delete(id);
      return;
    }
    this.retiring = { id, type, weight: type.weight, waited: 0 };
    type.weight = 0; // (no car takes it up from now on)
  }

  // The next in line that isn't on the roads already (a race may have one).
  async _loadNext() {
    this.loading = true;
    try {
      for (let tries = 0, skipped = 0; tries < TRIES && skipped < this.queue.length; ) {
        const k = this.queue[this.next++ % this.queue.length];
        if (this.traffic.type(k.id)) {
          skipped++;
          continue;
        }
        tries++;
        const got = await this.hooks.load(k.id);
        const type = got === k.id ? this.traffic.type(k.id) : null;
        if (!type) continue;
        type.weight = k.weight;
        type.parked = true;
        this.owned.set(k.id, { age: 0 });
        this._share(type);
        return;
      }
    } finally {
      this.loading = false;
    }
  }

  // A kind that has just come: its share of the cars out of sight take it up at once.
  _share(type) {
    const t = this.traffic;
    const free = t.cars.filter((c) => this._free(c) && (c.moving || type.parked));
    const total = t.types.reduce((s, k) => s + k.weight, 0) || 1;
    let n = Math.round((free.length * type.weight) / total);
    while (n-- > 0 && free.length) {
      const i = Math.floor(this.rand() * free.length);
      t.retype(free[i], type);
      free.splice(i, 1);
    }
  }
}
