import { clamp } from "./noise.js";
import { ROAD_HALF_WIDTH } from "./world/layout.js";
import { LessonCones } from "./lessonProps.js";

// More of the driving school's lessons that happen on one stretch of road
// (or a drag strip, kept empty for them). Each takes the lesson's Scene
// (lessonMore.js), and gives back its steps.

const STRIP = "britain-north-half"; // a wide, straight, empty road
const HILLS = "britainNorthHills"; // a country road

// The bar under her words, with a white dot: -1 (red) to 1 (red), 0 in the green.
const bar = (school, at) => (school.laneEl.firstElementChild.style.left = `${50 + clamp(at, -1, 1) * 44}%`);

// --- Steps the lessons share ------------------------------------------------

// Holding a speed (km/h) for `secs` seconds.
function hold(S, kmh, secs, say) {
  const { school, v } = S;
  let good = 0;
  return {
    say: () => `${say} ${school._speed(kmh)}. Keep the white dot in the green.`,
    hint: "Dot on the left: press GAS. Dot on the right: let go, or brake a little.",
    start: () => {
      school.laneEl.hidden = false;
      S.aim = kmh;
      good = 0;
    },
    update: (dt) => {
      const d = v.forwardSpeed * 3.6 - kmh;
      bar(school, d / 45);
      if (Math.abs(d) < 8) good += dt;
      else if (good > 1.5 && Math.abs(d) > 20) {
        school.fault("steady");
        good = 0;
      }
      if (good < secs) return false;
      school.laneEl.hidden = true;
      S.aim = null;
      return true;
    },
  };
}

// Driving on and stopping in a box `on` samples ahead, in lane k. `gentle`:
// braking hard is a fault.
function stopAt(S, on, k, say, gentle = false) {
  const { school, v } = S;
  let was = 0;
  let hard = 0;
  return {
    say,
    hint: "Press GAS, then brake gently for the yellow box.",
    start: () => {
      S.box(S.at.s + on * S.road.dir, k);
      was = v.speed;
      hard = 0;
    },
    update: (dt) => {
      // (How hard it's slowing, smoothed.)
      hard += ((was - v.speed) / Math.max(dt, 0.001) - hard) * Math.min(1, dt * 6);
      was = v.speed;
      if (gentle && hard > 8 && v.speed > 3) school.fault("hard");
      return school._stopInBox();
    },
  };
}

// Speeding up to `kmh`; then she shouts, and you stop. `good`, `late`: metres.
function shout(S, kmh, good, late, say, after) {
  const { school, v } = S;
  let from = null;
  let held = 0;
  const wait = 0.5 + Math.random() * 1.6;
  return [
    { say, hint: "Press GAS and speed up.", start: () => ((held = 0), (S.aim = kmh + 8)), update: (dt) => (held += v.forwardSpeed * 3.6 > kmh ? dt : 0) > wait },
    {
      say: "Stop!",
      start: () => {
        school.shout.hidden = false;
        from = [v.x, v.z];
        S.aim = 0;
      },
      update: () => {
        if (v.speed > 0.3) return false;
        school.shout.hidden = true;
        S.aim = null;
        const far = Math.hypot(v.x - from[0], v.z - from[1]);
        if (far >= late) school.faults.push("stop");
        S.say(`${far < good ? "Good stop!" : far < late ? "We stopped." : "That took too long."} ${after(school.distance(far))}`);
        return true;
      },
    },
    { update: () => school.stepTime > 3.6 },
  ];
}

// Onto the strip, in its middle, `s` samples along. (free: none of the rules
// of the road count there.)
function onStrip(S, s) {
  S.begin(STRIP, s, 0);
  const p = middle(S, s, 0);
  S.school.hooks.place(p.x, p.z, p.yaw);
  S.school.tidy.push(() => S.cones?.dispose());
}
// A place on it: `out` metres right of the middle.
function middle(S, s, out) {
  const { road } = S.road;
  const i = clamp(Math.round(s), 0, road.count - 1);
  const [x, z] = road.points[i];
  const [tx, tz] = road.tangents[i];
  return { x: x + tz * out, z: z - tx * out, yaw: Math.atan2(tx, tz), y: road.heights[i] };
}
const across = (S) => {
  const { x, z, yaw } = middle(S, S.at.s, 0);
  return (S.v.x - x) * Math.cos(yaw) - (S.v.z - z) * Math.sin(yaw);
};
const cones = (S, spots) => (S.cones = new LessonCones(S.school.scene, S.school.world, spots.map(([s, out]) => middle(S, s, out))));
// Every step free, and counting the cones you hit.
const onCones = (S, list) =>
  S.steps(
    list.map((step) => ({
      free: true,
      ...step,
      update: (dt) => {
        if (S.cones?.update(dt, S.v)) S.school.fault("cone");
        return step.update(dt);
      },
    })),
  );
const end = (S, say) => ({ say, update: () => S.school.stepTime > 3.2 });

// Another car ahead in your lane, kept at the speed `pace(time)` while you
// follow it. `want`: [nearest, furthest] gap (metres) that's good.
function followStep(S, say, lead, pace, want, secs) {
  const { school, v } = S;
  let good = 0;
  let time = 0;
  const mid = (want[0] + want[1]) / 2;
  return {
    say,
    hint: "Press GAS to follow. Let go if the dot goes to the left.",
    start: () => {
      school.laneEl.hidden = false;
      S.follow = lead;
    },
    update: (dt) => {
      const a = lead();
      const gap = a.aheadOf(S.at.s) - (a.car.type.length + v.length) / 2;
      const going = v.speed > 1 || a.speed > 1;
      if (going) time += dt;
      a.want = gap > want[1] * 1.6 ? 4 : going ? pace(time) : 0;
      bar(school, (gap - mid) / ((want[1] - want[0]) * 1.25));
      if (gap < want[0] * 0.4 && v.speed > 3) school.fault("close");
      if (gap > want[0] && gap < want[1] && v.speed > 4) good += dt;
      if (good < secs) return false;
      school.laneEl.hidden = true;
      S.follow = null;
      return true;
    },
  };
}

// A change of lane with a look and a signal.
function move(S, side, k, say, limit) {
  return {
    say,
    hint: `Hold LOOK BACK. Then signal ${side}, and steer gently ${side}.`,
    start: () => {
      S.looked = -99;
      S.signals[side] = -99;
      S.laneAim = k;
    },
    update: (dt) => {
      if (limit && S.ranOut(limit)) return false;
      if (!S.inLane(k, dt)) return false;
      S.changed(side);
      return true;
    },
  };
}

export const EXTRA = {
  // --- First steps ---

  smooth(S) {
    S.begin(HILLS, 110, 1);
    return S.steps([
      stopAt(S, 46, 1, "Let's stop so gently that nobody spills their juice. Drive on, then stop in the yellow box.", true),
      stopAt(S, 52, 1, "Nice. Brake early, then ease off the pedal just as we stop.", true),
      stopAt(S, 62, 1, "Once more, a little faster this time. Start braking sooner.", true),
      end(S, "Smooth as butter! That's how good drivers stop."),
    ]);
  },

  steady(S) {
    S.begin(HILLS, 110, 1);
    return S.steps([hold(S, 50, 6, "Let's keep the same speed. Drive at"), hold(S, 80, 6, "Good. Now speed up to"), hold(S, 40, 5, "Lovely. Now slow down to"), stopAt(S, 34, 1, "That was steady driving. Stop in the yellow box.")]);
  },

  checks(S) {
    const { school, v } = S;
    S.begin("britainSouthEast", 120, 1);
    const look = (say, secs) => {
      let due = 0;
      return [
        { update: () => v.speed > 6 && school.stepTime > 2.5 + Math.random() * 0.02, hint: "Press GAS to go." },
        {
          say,
          hint: "Hold down LOOK BACK.",
          start: () => {
            S.looked = -99;
            due = 0;
          },
          update: (dt) => {
            due += dt;
            if (due > secs && due - dt <= secs) school.fault("look");
            return S.fresh(S.looked);
          },
        },
      ];
    };
    return S.steps([
      { say: "A good driver always knows what's behind. Drive on, and look back each time I ask.", hint: "Press GAS to go.", still: true, update: () => v.speed > 6 },
      ...look("Look behind! Hold LOOK BACK, then let go.", 5),
      ...look("Good. And again, look behind!", 4),
      ...look("What's behind us now? Look!", 3.5),
      stopAt(S, 40, 1, "Great checking. Now look behind, then stop in the yellow box."),
    ]);
  },

  pullover(S) {
    const { school, v } = S;
    S.begin(HILLS, 110, 0);
    const kerb = (say) => ({
      say,
      hint: "Signal left, then stop in the yellow box by the kerb.",
      start: () => {
        S.signals.left = -99;
        S.box(S.at.s + 46, -0.3);
      },
      update: () => {
        if (!school._stopInBox()) return false;
        if (!S.fresh(S.signals.left)) school.fault("signal");
        school.mark.show(null);
        return true;
      },
    });
    const off = (say) => ({
      say,
      hint: "Hold LOOK BACK. Then signal right, and press GAS.",
      start: () => {
        S.looked = S.signals.right = -99;
        S.from = S.at.s;
      },
      update: () => {
        if (S.at.s - S.from < 6 || v.speed < 4) return false;
        S.changed("right");
        return true;
      },
    });
    return S.steps([
      { say: "Let's practise pulling over. Drive on for a bit.", hint: "Press GAS to go.", still: true, update: () => v.speed > 8 },
      kerb("Signal left, and stop by the kerb in the yellow box."),
      off("Good. To move off: look behind, signal right, then go."),
      kerb("Once more. Signal left, and stop in the yellow box."),
      off("Look behind, signal right, and off we go."),
      end(S, "Perfect. Look, signal, go. Every single time."),
    ]);
  },

  backwards(S) {
    const { school, v } = S;
    onStrip(S, 150);
    const A = 128; // (back to here)
    cones(S, [0, 1, 2, 3, 4, 5, 6, 7].flatMap((k) => [[A - 3 + k * 4, -2.3], [A - 3 + k * 4, 2.3]]));
    return onCones(S, [
      { say: "Let's go backwards, in a straight line. First look behind you.", hint: "Hold down LOOK BACK.", start: () => (S.looked = -99), update: () => S.fresh(S.looked) },
      {
        say: "Now hold REVERSE, and go slowly back between the cones into the yellow box.",
        hint: "Small turns of the wheel. Watch the picture from the back camera.",
        start: () => school.mark.show({ ...middle(S, A, 0), length: 6.5, width: 3 }),
        update: () => {
          if (v.forwardSpeed < -5) school.fault("fast");
          const { along } = school.mark.place(v);
          if (v.speed > 0.3 || along > 1.8) return false;
          if (along < -2.2) school.fault("stop");
          return true;
        },
      },
      end(S, "Well done. Going backwards is hard, and you did it."),
    ]);
  },

  // --- Car control ---

  slalom(S) {
    const { school, v } = S;
    onStrip(S, 40);
    const at = Array.from({ length: 8 }, (_, k) => 68 + k * 12);
    cones(S, at.map((s) => [s, 0]));
    let next = 0;
    S.weave = () => (next < at.length ? { s: at[next], out: next % 2 ? 2.4 : -2.4 } : null);
    return onCones(S, [
      {
        say: "See the cones? Go left of the first one, right of the next, then left again. Not too fast!",
        hint: "Press GAS gently, and weave from side to side.",
        start: () => (S.aim = 26),
        update: () => {
          if (next < at.length && S.at.s > at[next]) {
            if (Math.sign(across(S)) !== (next % 2 ? 1 : -1)) school.fault("weave");
            next++;
          }
          return next >= at.length && S.at.s > at[at.length - 1] + 6;
        },
      },
      { say: "Wheee! Lovely weaving. Now stop.", hint: "Press BRAKE.", start: () => (S.aim = 0), update: () => v.speed < 0.4 },
    ]);
  },

  gaps(S) {
    const { v } = S;
    onStrip(S, 40);
    const at = [[70, 0, 3.6], [88, 2.2, 3.4], [106, -2, 3.2], [124, 1, 3.0], [142, -1.2, 2.9]];
    cones(S, at.flatMap(([s, out, w]) => [[s, out - w / 2], [s, out + w / 2]]));
    S.weave = () => {
      const g = at.find(([s]) => s > S.at.s - 1);
      return g ? { s: g[0], out: g[1] } : null;
    };
    return onCones(S, [
      { say: "How wide is our car? Drive between each pair of cones. They get closer and closer!", hint: "Look at the gap, not at the cones.", start: () => (S.aim = 24), update: () => S.at.s > 148 },
      { say: "Right through the middle! Now stop.", hint: "Press BRAKE.", start: () => (S.aim = 0), update: () => v.speed < 0.4 },
    ]);
  },

  conestop(S) {
    const { school, v } = S;
    onStrip(S, 40);
    const LINES = [80, 130];
    cones(S, LINES.flatMap((s) => [-3, -1.5, 0, 1.5, 3].map((out) => [s, out])));
    const nose = () => (v.length ?? 4.6) / 2;
    const line = (k, say) => ({
      say,
      hint: "Creep up to the cones. Stop just before them.",
      start: () => (S.toCones = () => (LINES[k] - S.at.s) * 2 - nose()),
      update: () => {
        const left = S.toCones();
        if (v.speed > 0.2 || left > 12) return false;
        if (left > 5) {
          if (school.stepTime > 4 && !S.nudged) {
            S.nudged = true;
            S.say("A bit closer. Creep forwards.");
          }
          return false;
        }
        S.nudged = false;
        S.say(left < 0.3 ? "Oops, a bit too far!" : `Great! Only ${left < 1.2 ? "one big step" : `${Math.max(2, Math.round(left))} big steps`} away.`);
        S.toCones = null;
        return true;
      },
    });
    const past = (k) => ({
      free: true,
      start: () => {
        for (const c of S.cones.list) if (Math.abs(c.s0 - k) < 1) c.gone = true;
        S.aim = 30;
      },
      update: () => school.stepTime > 2.4,
    });
    S.cones.list.forEach((c, i) => (c.s0 = i < 5 ? 0 : 1));
    return onCones(S, [line(0, "Stop as close to the cones as you can, but don't touch them!"), past(0), line(1, "The cones are gone. Drive on, and do it again at the next line."), { ...end(S, "Now you know where the front of our car is."), start: () => S.cones.list.forEach((c) => (c.gone = true)) }]);
  },

  bigstop(S) {
    onStrip(S, 20);
    return onCones(S, [
      ...shout(S, 45, 24, 40, "This road is empty, so we can try some big stops. First, not too fast. Speed up!", (d) => `It took us ${d}.`),
      ...shout(S, 95, 75, 120, () => `Now much faster. Get up to ${S.school._speed(100)}!`, (d) => `Now it took ${d}. Twice as fast takes much more than twice as far!`),
    ]);
  },

  react(S) {
    onStrip(S, 20);
    const go = (say) => shout(S, 30 + Math.random() * 14, 22, 38, say, (d) => `${d}.`);
    return onCones(S, [...go("How quick are you? Drive along. When I shout, stop as fast as you can!"), ...go("Ready? Off you go again."), ...go("Last one. I might surprise you!"), end(S, "Super quick! Always be ready for a surprise.")]);
  },

  turnround(S) {
    const { school, v } = S;
    S.begin("kingsford-back-0", 150, 0);
    const p = S.road.spot(150, 0);
    school.traffic.hold = { x: p.x, z: p.z, r: 45 };
    school.tidy.push(() => (school.traffic.hold = null));
    const turned = () => Math.cos(v.heading - p.yaw); // 1: as we started, -1: right round
    const part = (step) => ({ free: true, ...step });
    S.turn = () => ({ yaw: p.yaw, road: S.road.road });
    return S.steps([
      part({ say: "We're going the wrong way! Let's turn round in the road. First, look behind you.", hint: "Hold down LOOK BACK.", start: () => (S.looked = -99), update: () => S.fresh(S.looked) }),
      part({ say: "Turn the wheel all the way right, go slowly across, and stop before the kerb.", hint: "Steer hard right, press GAS a little, then BRAKE.", start: () => (S.leg = 1), update: () => turned() < 0.45 && v.speed < 0.6 }),
      part({ say: "Now steer left, and REVERSE back across.", hint: "Hold REVERSE, with the wheel turned left. Then BRAKE.", start: () => (S.leg = 2), update: () => turned() < -0.1 && v.speed < 0.6 }),
      part({ say: "Last bit. Steer right, and drive off the way we came.", hint: "Steer right, and press GAS.", start: () => (S.leg = 3), update: () => turned() < -0.9 && v.forwardSpeed > 2 }),
      part(end(S, "Brilliant! Forwards, backwards, forwards.")),
    ]);
  },

  forest(S) {
    const { school, v } = S;
    const t = school.world.forests[0];
    const p = t.line[3];
    school.hooks.place(p.x, p.z, Math.atan2(p.tx, p.tz));
    S.road = { place: () => S.at, i: 0 };
    S.at = { s: 0, lane: 0, off: 0 };
    let k = 3;
    const along = () => {
      for (let i = k; i < Math.min(t.line.length, k + 20); i++) if (Math.hypot(t.line[i].x - v.x, t.line[i].z - v.z) < Math.hypot(t.line[k].x - v.x, t.line[k].z - v.z)) k = i;
      return k / t.line.length;
    };
    S.track = () => t.line[Math.min(t.line.length - 1, k + 5)];
    let off = 0;
    const on = (step) => ({
      free: true,
      ...step,
      update: (dt) => {
        off = school.world.trackDistance(v.x, v.z) > 3.4 ? off + dt : 0;
        if (off > 1) {
          off = 0;
          school.fault("track");
        }
        if (v.speed * 3.6 > 55) school.fault("fast");
        return step.update(dt);
      },
    });
    return S.steps([
      on({ say: `This is ${t.name}. Go slowly, and keep your wheels on the track.`, hint: "Press GAS gently.", start: () => (S.aim = 28), update: () => along() > 0.3 }),
      on({ say: "Look well ahead, round the next bend. Trees don't move out of the way!", update: () => along() > 0.65 }),
      on({ say: "Nearly through. Slow down at the end: there's a road, and cars go fast on it.", update: () => along() > 0.9 }),
      on({ say: "Stop before we get to the road.", hint: "Press BRAKE.", start: () => (S.aim = 0), update: () => v.speed < 0.4 }),
    ]);
  },

  // --- On the road ---

  follow(S) {
    S.begin(HILLS, 110, 1);
    let lead = null;
    const bring = () => (lead ??= S.bring(S.everyday("sedan"), { s: S.at.s + 17, lane: 1 }));
    bring();
    return S.steps([
      followStep(S, "Follow the blue car. Keep the white dot in the green: not too close, not too far.", () => lead, (t) => 12 + Math.sin(t / 3.2) * 4, [14, 42], 16),
      { ...stopAt(S, 40, 1, "That's a safe gap. Now let it go, and stop in the yellow box."), start: () => ((lead.want = 22), S.box(S.at.s + 44, 1)) },
    ]);
  },

  brakecar(S) {
    const { school, v } = S;
    S.begin("britainSouthEast", 110, 1);
    const lead = S.bring(S.everyday("hatchback"), { s: 127, lane: 1, colour: [0.9, 0.75, 0.1] });
    const gap = () => lead.aheadOf(S.at.s) - (lead.car.type.length + v.length) / 2;
    const brake = (say) => ({
      say,
      hint: "Press BRAKE.",
      start: () => {
        lead.want = 0;
        S.aim = 0;
      },
      update: () => {
        if (gap() < 2 && v.speed > 1) school.fault("close");
        if (v.speed > 0.4 || lead.speed > 0.4) return false;
        S.aim = null;
        return true;
      },
    });
    const go = (say, secs) => followStep(S, say, () => lead, () => 14, [14, 42], secs);
    return S.steps([
      go("Follow the yellow car. Watch its brake lights. It might stop suddenly!", 6),
      brake("It's stopping! Brake!"),
      go("Well done. The gap gave us time to stop. Off it goes again.", 5),
      brake("Brake!"),
      end(S, "Two good stops. Always leave a gap, and you'll always have time."),
    ]);
  },

  queue(S) {
    const { school, v } = S;
    S.begin(HILLS, 110, 1);
    const type = S.everyday("hatchback");
    const cars = [0, 1, 2].map((k) => S.bring(k === 1 ? S.everyday("sedan") : type, { s: 232 + k * 4.4, lane: 1, colour: [[0.8, 0.15, 0.12], [0.9, 0.9, 0.9], [0.15, 0.4, 0.75]][k] }));
    const gap = () => cars[0].aheadOf(S.at.s) - (type.length + v.length) / 2;
    return S.steps([
      { say: "Let's drive on. Look as far ahead as you can.", hint: "Press GAS to go.", start: () => (S.aim = 60), update: () => gap() < 130 },
      {
        say: "There's a queue ahead! Slow down early, and stop a car's length behind the last one.",
        hint: "Brake gently, and stop before the last car.",
        start: () => {
          S.aim = null;
          S.toCones = () => gap() - 5;
        },
        update: () => {
          if (v.speed > 0.4 || gap() > 16) return false;
          if (gap() < 2) school.fault("close");
          S.toCones = null;
          return true;
        },
      },
      { say: "Good. We can see the road behind its wheels, so that's enough room. Now we wait.", update: () => school.stepTime > 4 },
      {
        say: "They're moving! Wait for a gap, then follow.",
        hint: "Press GAS to go.",
        start: () => {
          cars.forEach((c) => (c.want = 16));
          S.aim = 35;
        },
        update: () => v.speed > 5 && school.stepTime > 4,
      },
      end(S, "That was a calm stop. No squealing brakes!"),
    ]);
  },

  broken(S) {
    const { school, v } = S;
    S.begin("britainSouthEast", 110, 0);
    S.load("worktruck");
    let truck = null;
    const past = () => truck.aheadOf(S.at.s);
    return S.steps([
      {
        say: "Let's drive on, in the left lane.",
        hint: "Press GAS to go.",
        start: () => (S.aim = 50),
        update: () => {
          if (S.ranOut(400)) return false;
          if (!truck && S.ready && v.speed > 5) {
            truck = S.bring(S.ready, { s: S.at.s + 75, lane: 0 });
            truck.blink = true;
          }
          return !!truck && past() < 110;
        },
      },
      move(S, "right", 1, "A truck has stopped in our lane. Look behind, signal right, and move over."),
      { say: "Lovely. Go past it slowly. Someone might get out.", update: () => (v.speed > 17 && Math.abs(past()) < 10 && school.fault("fast"), past() < -14) },
      move(S, "left", 0, "We're past. Now look, signal left, and move back."),
      stopAt(S, 36, 0, "Very neat. Stop in the yellow box."),
    ]);
  },

  downhill(S) {
    S.begin(HILLS, 104, 1, -1);
    return S.steps([hold(S, 40, 9, "This hill will try to speed us up. Use the brake, and keep to"), stopAt(S, 26, 1, "Well held! Now stop in the yellow box. It takes longer downhill, so brake sooner.", true)]);
  },

  // --- Parking ---

  bayback(S) {
    return bays(S, S.school.park, [
      [2, true, "Both of these are backwards. Drive just past the yellow bay, then press REVERSE and back in."],
      [8, true, "Parked! Now the next one. Drive out, go just past the yellow bay, and reverse in."],
    ]);
  },

  shopbay(S) {
    const shop = S.school.bigShops[0];
    return bays(S, shop, [[5, false, `We need some milk! Turn in to ${shop.name}, and park in the yellow bay.`]]);
  },

  fuelstop(S) {
    const { school, v } = S;
    const s = school.stations.find((q) => q.island.id === "britain");
    const left = school._keepsLeft(s.ox, s.oz);
    // (Along the road so the pumps are on the kerb side.)
    const d = (-s.tz * s.nx + s.tx * s.nz) * (left ? 1 : -1) > 0 ? 1 : -1;
    const from = s.at(-52 * d, ROAD_HALF_WIDTH - 2.4);
    const yaw = Math.atan2(s.tx * d, s.tz * d);
    school.hooks.place(from[0], from[1], yaw);
    S.road = { place: () => S.at, i: 0 };
    S.at = { s: 0, lane: 0, off: 0 };
    const spot = [...s.spots].sort((a, b) => a.w - b.w || a.u * d - b.u * d)[0];
    const [x, z] = s.at(spot.u, spot.w);
    S.lot = [s.at(-15 * d, (ROAD_HALF_WIDTH + spot.w) / 2), [x, z]];
    return S.steps([
      { free: true, say: "We need fuel. Signal left, and turn in to the fuel station.", hint: "Signal left, then steer in slowly.", update: () => Math.hypot(v.x - x, v.z - z) < 24 },
      {
        free: true,
        say: "Now go slowly, and stop next to the pump, in the yellow box.",
        hint: "Stop in the yellow box.",
        start: () => {
          if (!S.fresh(S.signals.left)) school.fault("signal");
          school.mark.show({ x, z, yaw, length: 6, width: 2.8 });
        },
        update: () => {
          if (v.speed * 3.6 > 45) school.fault("fast");
          const { along, across: side } = school.mark.place(v);
          return v.speed < 0.3 && Math.abs(along) < 2 && Math.abs(side) < 1.5;
        },
      },
      end(S, "Perfect. Right by the pump, so the hose can reach."),
    ]);
  },

  homepark(S) {
    const { school, v } = S;
    const h = school.home;
    const d = (-h.tz * h.nx + h.tx * h.nz) * (school._keepsLeft(h.ox, h.oz) ? 1 : -1) > 0 ? 1 : -1;
    const P = h.park;
    // Where the drive meets the road, and back along the road from there.
    const u = (P.x - h.ox) * h.tx + (P.z - h.oz) * h.tz;
    const from = h.at(u - 55 * d, ROAD_HALF_WIDTH - 2.4);
    school.hooks.place(from[0], from[1], Math.atan2(h.tx * d, h.tz * d));
    S.road = { place: () => S.at, i: 0 };
    S.at = { s: 0, lane: 0, off: 0 };
    S.lot = [h.at(u - 13 * d, ROAD_HALF_WIDTH - 5.5), h.at(u - 1.5 * d, ROAD_HALF_WIDTH + 2), [P.x, P.z]];
    const into = Math.atan2(h.nx, h.nz);
    return S.steps([
      { free: true, say: "Home time! Signal left, slow right down, and turn in to your drive.", hint: "Signal left, then turn in slowly between the gateposts.", update: () => Math.hypot(v.x - P.x, v.z - P.z) < 13 },
      {
        free: true,
        say: "Nearly home. Stop in the yellow box, in front of the garage.",
        hint: "Go very slowly, and stop in the box.",
        start: () => {
          if (!S.fresh(S.signals.left)) school.fault("signal");
          school.mark.show({ x: P.x, z: P.z, yaw: into, length: 6.4, width: 3.2 });
        },
        update: (dt) => school._parked(dt, false, 2),
      },
      end(S, "Home, safe and sound. Well done."),
    ]);
  },

  tight: (S, MAKE) => MAKE.parallel(S, 7.6),

  // --- Bad weather ---

  wethill(S, MAKE) {
    S.school.tidy.push(S.school.hooks.sky({ hour: 12, weather: "rain" }));
    return MAKE.hill(S);
  },

  snow(S) {
    S.begin(HILLS, 130, 1);
    S.school.tidy.push(S.school.hooks.sky({ hour: 11, weather: "snow" }));
    return S.steps([
      hold(S, 40, 7, "Snow is very slippery. Press GAS gently, and drive at only"),
      ...shout(S, 32, 40, 75, "Let's see how long it takes to stop. Keep going!", (d) => `It took ${d}! On snow we need a huge gap.`),
      stopAt(S, 46, 1, "Now stop the snowy way. Brake very early, and very gently.", true),
      end(S, "Slow and gentle. That's how to drive on snow."),
    ]);
  },

  // --- Motorways ---

  mwgap(S) {
    S.begin("motorwayBritain", 40, 1);
    const lead = S.bring(S.everyday("sedan"), { s: 66, lane: 1, colour: [0.15, 0.4, 0.75] });
    return S.steps([
      followStep(S, "On a motorway we go faster, so we need a bigger gap. Follow the blue car. Keep the dot in the green.", () => lead, (t) => Math.min(25, 10 + t * 2), [28, 80], 18),
      end(S, "That's a good gap. If it stops, we can stop too."),
    ]);
  },

  mwpass(S) {
    const { v } = S;
    S.begin("motorwayBritain", 34, 0);
    S.load("worktruck");
    let truck = null;
    const go = (step) => ({
      ...step,
      update: (dt) => {
        if (S.ranOut(552)) return false;
        if (!truck && S.ready) truck = S.bring(S.ready, { s: S.at.s + 40 + v.speed * 2, lane: 0, speed: 14 });
        if (!truck) return false;
        truck.want = v.speed > 2 || truck.speed > 1 ? 15 : 0;
        return step.update(dt, truck.aheadOf(S.at.s) - (truck.car.type.length + v.length) / 2);
      },
    });
    return S.steps([
      go({ say: () => `There's a slow truck in our lane. Speed up to ${S.school._speed(80)}.`, hint: "Press GAS and catch up with the truck.", start: () => (S.aim = 80), update: (dt, g) => v.speed > 17 && g < 75 }),
      go(move(S, "right", 1, "Look behind, signal right, and move out in plenty of time.")),
      go({ say: () => `Now go past, at about ${S.school._speed(110)}.`, hint: "Press GAS until we're well past the truck.", start: () => (S.aim = 110), update: (dt, g) => g < -32 }),
      go(move(S, "left", 0, "We can see all of it behind us. Look, signal left, and move back in.")),
      end(S, "Out, past, and back in. Don't stay in the overtaking lane!"),
    ]);
  },

  mwstop(S) {
    const { school, v } = S;
    S.begin("motorwayBritain", 60, 0);
    return S.steps([
      { say: "Let's drive along the motorway.", hint: "Press GAS to go.", start: () => (S.aim = 85), update: () => v.speed > 18 },
      {
        say: "Oh no, the engine is making a funny noise! Signal left, and stop on the hard shoulder, in the yellow box.",
        hint: "Signal left, steer gently left past the white line, and stop.",
        start: () => {
          S.aim = null;
          S.signals.left = -99;
          S.box(S.at.s + 100, -1);
          S.laneAim = -1;
        },
        update: () => {
          if (!school._stopInBox()) return false;
          if (!S.fresh(S.signals.left)) school.fault("signal");
          const { across: side } = school.mark.place(v);
          if (Math.abs(side) > 1.8) school.fault("stop");
          return true;
        },
      },
      { say: "Well done. Now we'd get out on the left, stand behind the barrier, and call for help.", update: () => school.stepTime > 5 },
      {
        say: "Oh, the engine is fine again! Look behind, signal right, speed up, then join the motorway.",
        hint: "Hold LOOK BACK. Signal right. Press GAS, then steer gently right.",
        start: () => {
          S.looked = S.signals.right = -99;
          S.laneAim = 0;
          S.from = S.at.s;
          school.mark.show(null);
        },
        update: (dt) => {
          if (S.ranOut(552)) return false;
          if (S.at.s - S.from < 12 || !S.inLane(0, dt)) return false;
          S.changed("right");
          if (v.speed < 11) school.fault("slow");
          return true;
        },
      },
      end(S, "Good thinking. You kept us safe."),
    ]);
  },

  // --- Surprises ---

  fireengine: (S, MAKE) => MAKE.ambulance(S, "firetruck", "a fire engine"),

  police(S) {
    const { school, v } = S;
    S.begin("britainNorth", 424, 1);
    S.load("police");
    let car = null;
    let steady = 0;
    const watch = (step) => ({
      ...step,
      update: (dt) => {
        if (S.ranOut(680)) return false;
        // (It stays behind you, whichever lane you're in.)
        const behind = -car.aheadOf(S.at.s);
        car.laneTo = Math.max(0, S.at.lane + clamp(-S.at.off / 4, -0.4, 0.4));
        car.want = clamp(v.speed + (behind - 16) * 0.5, 0, 26);
        return step.update(dt);
      },
    });
    return S.steps([
      { say: "Let's go for a drive.", hint: "Press GAS to go.", still: true, start: () => (S.aim = 55), update: (dt) => !S.ranOut(600) && (steady += v.speed > 9 ? dt : 0) > 2 && !!S.ready },
      watch({
        say: "Blue lights behind us! Have a look.",
        hint: "Hold down LOOK BACK.",
        start: () => {
          S.looked = -99;
          car = S.bring(S.ready, { s: S.at.s - 24, lane: 1, speed: v.speed });
          car.speed = v.speed;
          school.beacons.add(car.car);
          school.tidy.push(() => school.beacons.remove(car.car));
        },
        update: () => S.fresh(S.looked),
      }),
      watch({
        say: "The police want us to stop. Don't panic. Signal left, and stop by the kerb in the yellow box.",
        hint: "Signal left, move over, and stop in the yellow box.",
        start: () => {
          S.aim = null;
          S.signals.left = -99;
          S.laneAim = 0;
          S.box(Math.min(672, S.at.s + 62), -0.25);
        },
        update: () => {
          if (!school._stopInBox()) return false;
          if (!S.fresh(S.signals.left)) school.fault("signal");
          return true;
        },
      }),
      watch({ say: "The officer says: hello there! I just wanted to tell you what a good driver you are.", start: () => school.mark.show(null), update: () => school.stepTime > 6 }),
      watch({
        say: "Phew! Look behind, signal right, and off we go.",
        hint: "Hold LOOK BACK, signal right, then press GAS.",
        start: () => {
          S.looked = S.signals.right = -99;
          S.aim = 40;
          S.from = S.at.s;
        },
        update: () => {
          if (v.speed < 4 || S.at.s - S.from < 6) return false;
          S.changed("right");
          return true;
        },
      }),
      end(S, "You stayed calm and stopped safely. Well done."),
    ]);
  },
};

// Parking in bays of a car park (or a shop's): [which, backwards, say] each.
function bays(S, park, list) {
  const { school } = S;
  const [x, z] = park.at(-18, ROAD_HALF_WIDTH + 4);
  school.hooks.place(x, z, Math.atan2(park.tx, park.tz));
  S.road = { place: () => S.at, i: 0 };
  S.at = { s: 0, lane: 0, off: 0 };
  const { traffic } = school;
  const away = [];
  school.tidy.push(() => (traffic.cars = traffic.cars.concat(away)));
  return S.steps(
    list.map(([i, back, say]) => {
      const bay = school._freeBay(i, park);
      // (If they're all taken, whoever's in it has gone for now.)
      const inIt = (c) => Math.hypot(c.x - bay.x, c.z - bay.z) < 2.2;
      away.push(...traffic.cars.filter(inIt));
      traffic.cars = traffic.cars.filter((c) => !inIt(c));
      return {
        free: true,
        say,
        hint: back ? "The picture from the back camera helps. Little turns of the wheel." : "Go very slowly. Turn the wheel a lot, then straighten up.",
        start: () => school.mark.show({ ...bay, yaw: bay.yaw + (back ? Math.PI : 0), length: 5.4, width: 2.6 }),
        update: (dt) => school._parked(dt, back),
      };
    }),
  );
}
