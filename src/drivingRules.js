import { ROAD_HALF_WIDTH } from "./world/layout.js";

// What counts as a mistake, whoever is watching: the driving teacher
// (lessons.js) or your drive score (driveScore.js). `fault(kind)` is called
// each time, kinds as in lessonList.js FAULTS.

export const keepsLeft = (world, x, z) => (world.islandAt(x, z)?.def.drive ?? "left") === "left";

export class DrivingRules {
  constructor({ world, vehicle, fault }) {
    Object.assign(this, { world, vehicle, fault });
    this.reset();
  }

  reset() {
    this.timers = {};
    this.lastImpact = this.vehicle.impact;
    this.landings = this.vehicle.landings;
  }

  // Each frame. `most`: the limit here, km/h (Infinity: none that counts);
  // `free`: only bumps count (off the road on purpose); `allowed(x, z)`:
  // places off the road it's fine to drive (none, if left out).
  watch(dt, { most = Infinity, free = false, allowed = null } = {}) {
    const v = this.vehicle;
    if (v.impact > this.lastImpact + 0.12 && v.landings === this.landings) this.fault(v.impact > 0.45 ? "crash" : "bump");
    this.lastImpact = v.impact;
    this.landings = v.landings;
    if (free) return;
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
    const onRoad = edge <= 1.2;
    during("side", moving && !meeting && (onRoad || !allowed) && !road.style && Math.abs(along) > 0.7 && (keepsLeft(this.world, v.x, v.z) ? out > 1.3 : out < -1.3), 1.2);
    during("road", moving && !meeting && !onRoad && !allowed?.(v.x, v.z), 0.8);
    during("speeding", v.speed * 3.6 > most * 1.12 + 2, 2.5);
    during("ring", moving && !!road.ring && Math.abs(along) > 0.7 && along * road.oneWay < 0 && dist < 7, 1);
  }
}
