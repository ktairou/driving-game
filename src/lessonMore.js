import { clamp } from "./noise.js";
import { ROAD_HALF_WIDTH } from "./world/layout.js";
import { RoadActor, Stretch } from "./roadActor.js";
import { EXTRA } from "./lessonExtra.js";

// The driving school's lessons that happen on one stretch of road, with
// something going on there: a slow truck, road works, an ambulance, the dark,
// rain and fog, a hill, a motorway's lanes, a gap between parked cars.
// (lessons.js has the school itself, and the lessons along a route.)
//
// Each takes the school and gives back its steps. Anything it puts in the
// world is undone by what it adds to school.tidy (run when the lesson ends).

export const FRESH = 9; // seconds a look behind, or a signal, counts for
const GO = { hint: "Press GAS to go.", still: true };

export function moreSteps(school, lesson) {
  const S = new Scene(school);
  return MAKE[lesson.id]?.(S) ?? EXTRA[lesson.id](S, MAKE);
}

// What the lessons share.
class Scene {
  constructor(school) {
    this.school = school;
    school.stage = this;
    this.v = school.vehicle;
    this.looked = -99;
    this.signals = { left: -99, right: -99 };
    this.actors = [];
    this.last = 0;
    school.tidy.push(() => this.actors.forEach((a) => a.remove()));
  }

  say(text, now = true) {
    this.school.say(text, now);
  }

  // You, on the stretch of road this lesson uses, at a standstill.
  begin(id, s, lane, dir = 1) {
    this.road = new Stretch(this.school.world, id, dir);
    this.road.i = s;
    const p = this.road.spot(s, lane);
    this.school.hooks.place(p.x, p.z, p.yaw);
    this.at = { s, lane, off: 0 };
  }

  // Gets a kind of vehicle ready to be brought in later (this.ready).
  async load(kind) {
    const { hooks, traffic, tidy, token } = this.school;
    const had = !!traffic.type(kind);
    const got = await hooks.kinds.load(kind);
    const release = () => had || hooks.kinds.release([kind]);
    if (this.school.token !== token) {
      release();
      return;
    }
    tidy.push(release);
    this.ready = traffic.type(got);
  }

  // Something else on the road.
  bring(type, spec) {
    const a = new RoadActor(this.road, this.school.traffic, type, spec);
    this.actors.push(a);
    return a;
  }

  // An everyday kind that's always there.
  everyday(kind) {
    const { traffic } = this.school;
    return traffic.type(kind) ?? traffic.types.find((t) => t.parked) ?? traffic.types[0];
  }

  // Every frame, whichever step it is.
  update(dt) {
    const { school, v } = this;
    const now = school.clock;
    if (school.input().lookBack) this.looked = now;
    const side = school.indicators.side;
    if (side) this.signals[side] = now;
    this.at = this.road.place(v);
    this.road.i = Math.round(this.at.s);
    for (const a of this.actors) a.update(dt, v);
  }

  // Wraps the steps so the shared things happen in each.
  steps(list) {
    return list.map((step) => {
      const { update, ...rest } = step;
      return {
        ...rest,
        update: (dt) => {
          this.update(dt);
          return update(dt);
        },
      };
    });
  }

  fresh(when) {
    return this.school.clock - when < FRESH;
  }

  // In that lane, and settled in it.
  inLane(k, dt) {
    this.settled = this.at.lane === k && Math.abs(this.at.off) < 1.25 ? (this.settled ?? 0) + dt : 0;
    return this.settled > 0.35;
  }

  // A change of lane to the `side`, into lane k: was it looked for and signalled?
  changed(side) {
    if (!this.fresh(this.looked)) this.school.fault("look");
    else if (!this.fresh(this.signals[side])) this.school.fault("signal");
  }

  // A yellow box to stop in, `on` samples further along in lane k.
  box(s, k) {
    this.school.mark.show({ ...this.road.spot(s, k), length: 9, width: 3.2 });
  }

  // Metres left before sample s.
  to(s) {
    return (s - this.at.s) * this.road.dir * 2;
  }

  // The road has run out before the lesson's done: from the top.
  ranOut(s) {
    if (this.to(s) > 0) return false;
    const { school } = this;
    const id = school.lesson.id;
    school.hooks.toast("The road ran out. Let's start again");
    school.start(id);
    return true;
  }

  // Driving off, then stopping hard when she shouts. (`good`, `late`: metres.)
  emergency(good, late, after) {
    const { school, v } = this;
    let fast = 0;
    let from = null;
    return [
      { say: "Drive off and speed up. When I shout stop, brake hard!", hint: "Press GAS and speed up.", update: (dt) => (fast += v.forwardSpeed > 12.5 ? dt : 0) > 1 },
      {
        say: "Stop!",
        start: () => {
          school.shout.hidden = false;
          from = [v.x, v.z];
        },
        update: () => {
          if (v.speed > 0.3) return false;
          school.shout.hidden = true;
          const far = Math.hypot(v.x - from[0], v.z - from[1]);
          if (far >= late) school.faults.push("stop");
          this.say(`${far < good ? "Good stop!" : far < late ? "We stopped." : "That took too long."} ${after(school.distance(far))}`);
          return true;
        },
      },
    ];
  }
}

const MAKE = {
  // Backwards into a space between two parked cars, by the kerb.
  parallel(S, GAP = 9) {
    const { school, v } = S;
    const { traffic, world } = school;
    const FRONT = -462; // along Kingsford's main street, where parking is allowed
    // (GAP: metres between the two cars.)
    const { road, index } = world.network.nearest(FRONT, 0);
    const z = road.points[index][1];
    const kerb = z + ROAD_HALF_WIDTH - 1.05;
    // Any cars parked there already are out of the way for now.
    const moved = traffic.cars.filter((c) => c.kerb && Math.abs(c.x - (FRONT - 10)) < 34 && Math.abs(c.z - kerb) < 3);
    traffic.cars = traffic.cars.filter((c) => !moved.includes(c));
    const type = S.everyday("hatchback");
    const L = type.length;
    const front = traffic.addParked(FRONT, kerb, Math.PI / 2, undefined, type.id);
    const back = traffic.addParked(FRONT - GAP - L, kerb, Math.PI / 2, undefined, type.id);
    front.kerb = back.kerb = true;
    // (Other drivers wait: one stopped right behind you would be in the way.)
    traffic.hold = { x: FRONT - 10, z: kerb, r: 30 };
    school.tidy.push(() => {
      traffic.hold = null;
      traffic.cars = traffic.cars.filter((c) => c !== front && c !== back).concat(moved);
    });
    S.road = { place: () => S.at, i: 0 };
    S.at = { s: 0, lane: 0, off: 0 };
    const out = kerb - 1.05 * 2 - 1.1; // beside the front car, about a metre off it
    school.hooks.place(FRONT - 42, out - 1.5, Math.PI / 2);
    const box = (x, w, length) => school.mark.show({ x, z: w, yaw: Math.PI / 2, length, width: 2.5, y: front.y });
    return S.steps([
      {
        free: true,
        say: "Let's park between two cars. First, drive up and stop next to the one in front.",
        hint: "Stop in the yellow box, level with the front car.",
        start: () => box(FRONT, out, 5.4),
        update: () => v.speed < 0.2 && Math.abs(v.x - FRONT) < 2.4 && Math.abs(v.z - out) < 1.5,
      },
      { free: true, say: "Good. Now look behind you.", hint: "Hold down LOOK BACK.", update: () => S.fresh(S.looked) && school.stepTime > 0.6 },
      {
        free: true,
        say: "Now REVERSE slowly. Turn the wheel left to go in, then right to straighten up.",
        hint: "Go very slowly. If it goes wrong, drive out and try again.",
        start: () => box(FRONT - L / 2 - GAP / 2, kerb - 0.05, GAP - 2),
        update: (dt) => school._parked(dt, false, 1.7),
      },
    ]);
  },

  // Stopping on a steep hill, and setting off without rolling back.
  hill(S) {
    const { school, v } = S;
    S.begin("britainNorthHills", 26, 1);
    let from = null;
    let back = 0;
    v.rollsBack = true;
    school.tidy.push(() => (v.rollsBack = false));
    const stop = (s, say) => ({ say, hint: "Press GAS, then stop in the yellow box.", start: () => S.box(s, 1), update: () => school._stopInBox() });
    const off = (say) => ({
      say,
      hint: "Hold BRAKE. Press GAS as well. Then let go of BRAKE.",
      start: () => {
        school.mark.show(null);
        from = S.at.s;
        back = 0;
      },
      update: () => {
        const gone = (S.at.s - from) * 2;
        back = Math.min(back, gone);
        if (back < -1.2) {
          school.fault("roll");
          from = S.at.s;
          back = 0;
          return false;
        }
        return gone > 9;
      },
    });
    return S.steps([
      stop(52, "Hills try to pull us back down. Drive up, and stop in the yellow box."),
      off("Keep holding BRAKE! Now press GAS too, then let go of BRAKE. We mustn't roll back."),
      stop(86, "Well done! Let's do that once more. Stop in the next yellow box."),
      off("Hold BRAKE, press GAS, then let go of BRAKE."),
      { say: "Perfect! You can start on any hill now.", update: () => school.stepTime > 3 },
    ]);
  },

  // In the dark, with a broken-down car in the lane.
  night(S) {
    const { school, v } = S;
    S.begin("britainNorthHills", 468, 1, -1);
    school.tidy.push(school.hooks.sky({ hour: 21.7, weather: "sunny" }));
    const AT = 318;
    let broken = null;
    return S.steps([
      { say: "It's dark now. Our lights are on, but we can't see very far. Drive on, not too fast.", ...GO, update: () => S.to(400) < 0 },
      {
        start: () => {
          broken = S.bring(S.everyday("hatchback"), { s: AT, lane: 1 });
          broken.blink = true;
        },
        say: "Keep looking at the end of our light. Be ready to stop.",
        update: () => S.to(AT) < 105,
      },
      {
        say: "Look, a broken-down car! Slow down, signal right, and go round it.",
        hint: "Signal right, then steer into the lane on the right.",
        update: () => {
          const m = S.to(AT);
          if (Math.abs(m) < 9 && v.speed > 17) school.fault("fast");
          if (m > -9) return false;
          if (!S.fresh(S.signals.right)) school.fault("signal");
          return true;
        },
      },
      {
        say: "Well spotted! Now signal left, and go back to our lane.",
        hint: "Signal left, then steer gently left.",
        update: (dt) => S.inLane(1, dt),
      },
      { say: "Lovely. Stop in the yellow box ahead.", start: () => S.box(Math.max(184, S.at.s - 60), 1), update: () => school._stopInBox() },
    ]);
  },

  // Stopping on a wet road, then following a car through fog.
  rain(S) {
    const { school, v } = S;
    S.begin("britainNorthHills", 180, 1);
    school.tidy.push(school.hooks.sky({ hour: 12, weather: "rain" }));
    let lead = null;
    let good = 0;
    const fogFrom = () => {
      school.hooks.sky({ weather: "fog" });
      school.laneEl.hidden = false;
      lead = S.bring(S.everyday("sedan"), { s: S.at.s + 19, lane: 1 });
    };
    return S.steps([
      { say: "It's raining. Wet roads are slippery, so it takes longer to stop. Let's try it.", update: () => school.stepTime > 5 },
      ...S.emergency(26, 48, (d) => `It took ${d}. On a dry road, we'd stop sooner. So in the rain, leave a bigger gap.`),
      { update: () => school.stepTime > 6.5 },
      {
        say: "Now it's foggy too! Follow the car in front. Keep the white dot in the green: not too close, not too far.",
        hint: "Press GAS to follow. Brake if the dot goes to the left.",
        start: fogFrom,
        update: (dt) => {
          const gap = lead.gone ? 99 : lead.aheadOf(S.at.s) - lead.car.type.length / 2 - v.length / 2;
          // (It sets off when you do.)
          lead.want = gap > 55 ? 4 : v.speed > 1 || lead.speed > 1 ? 11 : 0;
          school.laneEl.firstElementChild.style.left = `${50 + clamp((gap - 30) / 34, -1, 1) * 44}%`;
          if (gap < 8 && v.speed > 3) school.fault("close");
          if (gap > 16 && gap < 46 && v.speed > 5) good += dt;
          return good > 15 || S.to(440) < 0;
        },
      },
      {
        say: "That's a safe gap. Now stop gently in the yellow box.",
        start: () => {
          school.laneEl.hidden = true;
          lead.want = 17;
          S.box(Math.min(478, S.at.s + 36), 1);
        },
        update: () => school._stopInBox(),
      },
    ]);
  },

  // Past a slow truck, and back in.
  overtake(S) {
    const { school, v } = S;
    S.begin("britainNorthHills", 178, 0);
    let truck = null;
    const gap = () => truck.aheadOf(S.at.s) - (truck.car.type.length + v.length) / 2;
    S.load("worktruck");
    const go = (step) => ({
      ...step,
      update: (dt) => {
        // (A little further on, if it took a while to get here.)
        if (!truck && S.ready) truck = S.bring(S.ready, { s: S.at.s + 26 + v.speed * 1.5, lane: 0, speed: 9 });
        if (!truck) return S.ranOut(330);
        truck.want = v.speed > 2 || truck.speed > 1 ? 9.5 : 0;
        const g = gap();
        if (S.at.lane === 0 && g > -4 && g < 5 && v.speed > 4) school.fault("close");
        return !S.ranOut(472) && step.update(dt, g);
      },
    });
    return S.steps([
      go({ say: "There's a slow truck ahead. Follow it, but don't get too close.", hint: "Press GAS and follow the truck.", update: (dt, g) => v.speed > 7 && g < 34 && school.stepTime > 4 }),
      go({ say: "Let's go past it. First, look behind you.", hint: "Hold down LOOK BACK.", start: () => (S.looked = -99), update: () => S.fresh(S.looked) }),
      go({
        say: "It's clear. Signal right, then move into the next lane.",
        hint: "Signal right, then steer gently right.",
        update: (dt) => {
          if (!S.inLane(1, dt)) return false;
          S.changed("right");
          return true;
        },
      }),
      go({ say: "Now speed up, and go past the truck.", hint: "Press GAS until you're well past the truck.", update: (dt, g) => g < -(truck.car.type.length + v.length) - 9 }),
      go({
        say: "We're well past it. Signal left, and move back in.",
        hint: "Signal left, then steer gently left.",
        update: (dt) => {
          if (!S.inLane(0, dt)) return false;
          if (!S.fresh(S.signals.left)) school.fault("signal");
          return true;
        },
      }),
      { say: "Super overtaking! Now stop in the yellow box.", start: () => S.box(Math.min(484, S.at.s + 50), 0), update: () => ((truck.want = 5), school._stopInBox()) },
    ]);
  },

  // A lane closed by cones.
  works(S) {
    const { school, v } = S;
    S.begin("britainWest", 52, 0);
    const zone = school.roadworks().find((z) => z.road === S.road.road);
    const knocked = () => zone.cones.filter((c) => c.knocked).length;
    const taper = zone.i0 - 13; // where the cones start to close it
    let had = knocked();
    let late = false;
    const careful = (step) => ({
      ...step,
      update: (dt) => {
        const n = knocked();
        if (n > had) school.fault("cone");
        had = n;
        return step.update(dt);
      },
    });
    return S.steps([
      { say: "There are road works ahead. Look out for the signs, and slow down.", ...GO, update: () => S.to(zone.i0 - 46) < 0 },
      careful({
        say: "Our lane is closed ahead. Look behind, signal right, and move over.",
        hint: "Signal right, then steer into the next lane.",
        update: (dt) => {
          if (!S.inLane(1, dt) && S.at.lane < 2) {
            if (S.to(taper) < 0 && !late) {
              late = true;
              school.fault("late");
            }
            return S.to(zone.i1) < 0;
          }
          S.changed("right");
          return true;
        },
      }),
      careful({
        say: () => `That's it. Keep to ${school._speed(50)}, and stay away from the cones.`,
        update: () => {
          if (v.speed > 17 && S.to(zone.i0) < 0) school.fault("works");
          return S.to(zone.i1 + 12) < 0;
        },
      }),
      careful({
        say: "We're through! Signal left, and move back over.",
        hint: "Signal left, then steer gently left.",
        update: (dt) => {
          if (!S.inLane(0, dt)) return S.to(290) < 0;
          if (!S.fresh(S.signals.left)) school.fault("signal");
          return true;
        },
      }),
      { say: "Great. Now stop in the yellow box.", start: () => S.box(S.at.s + 42, 0), update: () => school._stopInBox() },
    ]);
  },

  // Over and back across a motorway's lanes.
  lanes(S) {
    const { school, v } = S;
    S.begin("motorwayBritain", 34, 1);
    const move = (side, k, say) => [
      {
        say,
        hint: `Hold LOOK BACK. Then signal ${side}, and steer gently ${side}.`,
        start: () => {
          S.looked = -99;
          S.signals[side] = -99;
        },
        update: (dt) => {
          if (S.ranOut(548)) return false;
          if (!S.inLane(k, dt)) return false;
          S.changed(side);
          return true;
        },
      },
      { say: "Nicely done.", update: () => !S.ranOut(548) && school.stepTime > 1.6 },
    ];
    return S.steps([
      { say: () => `Let's change lanes on the motorway. Speed up to about ${school._speed(80)}.`, ...GO, update: () => v.speed > 19 },
      ...move("right", 2, "Look behind, signal right, and move over one lane."),
      ...move("right", 3, "One more to the right. Look, signal, move."),
      ...move("left", 2, "Now back to the left. Look, signal, move."),
      ...move("left", 1, "And once more to the left."),
      { say: "Look, signal, move. That's the safe way, every time!", update: () => school.stepTime > 3.5 },
    ]);
  },

  // Getting out of an ambulance's way.
  // (Or a fire engine's: `kind`, and what she calls it.)
  ambulance(S, kind = "ambulance", name = "an ambulance") {
    const { school, v } = S;
    S.begin("britainNorth", 424, 1);
    S.load(kind);
    let amb = null;
    let steady = 0;
    let held = 0;
    const way = () => (amb ? amb.aheadOf(S.at.s) : -99);
    const hoot = { due: 0 };
    const watch = (step) => ({
      ...step,
      update: (dt) => {
        if (S.ranOut(650)) return false;
        // Others in its way pull over for it.
        if ((hoot.due -= dt) < 0) {
          hoot.due = 1.5;
          const c = amb.car;
          if (!amb.gone) school.traffic.honk(c.x, c.z, c.yaw);
        }
        held = way() < 0 && way() > -22 && Math.abs(S.at.lane - amb.lane) < 0.6 ? held + dt : 0;
        if (held > 4) {
          held = 0;
          school.fault("block");
        }
        return step.update(dt);
      },
    });
    return S.steps([
      { say: "Let's go for a drive. Keep your eyes and ears open!", ...GO, update: (dt) => !S.ranOut(600) && (steady += v.speed > 10 ? dt : 0) > 2.5 && !!S.ready },
      watch({
        say: "Can you hear that? Look behind you!",
        hint: "Hold down LOOK BACK.",
        start: () => {
          S.looked = -99;
          amb = S.bring(S.ready, { s: Math.max(350, S.at.s - 62), lane: 1, speed: 22 });
          amb.speed = 18;
          school.beacons.add(amb.car);
          school.tidy.push(() => school.beacons.remove(amb.car));
        },
        update: () => S.fresh(S.looked) || way() > -35,
      }),
      watch({
        say: `It's ${name}! Signal left, move to the left lane, and slow right down.`,
        hint: "Signal left, steer left, then brake.",
        update: (dt) => {
          if (way() > 12) return true;
          if (!S.inLane(0, dt) || v.speed > 8) return false;
          if (!S.fresh(S.signals.left)) school.fault("signal");
          return true;
        },
      }),
      watch({ say: "Well done. Let it go past.", update: () => way() > 26 || amb.gone }),
      watch({
        say: "All clear. Someone needs its help, and you let it through. Off we go again.",
        ...GO,
        update: () => v.speed > 6 && school.stepTime > 3,
      }),
      { say: "Stop in the yellow box ahead.", start: () => S.box(Math.min(662, S.at.s + 45), S.at.lane ? 1 : 0), update: () => school._stopInBox() },
    ]);
  },
};
