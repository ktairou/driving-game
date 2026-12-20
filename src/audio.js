import { clamp } from "./noise.js";
import engineWorkletUrl from "./engineWorklet.js?url";

// All sound is made on the fly with the Web Audio API, so there are no
// sound files to download. iPads only allow sound after the first tap,
// so `start()` is called from a touch.

function noiseBuffer(ctx, seconds, brown = false) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    if (brown) {
      last = (last + 0.02 * w) / 1.02;
      d[i] = last * 3.5;
    } else d[i] = w;
  }
  return buf;
}

// The kinds of engine sound (each garage entry names one, see garage.js).
// Combustion engines play one recorded-in-code engine cycle, faster as the
// revs rise:
//   offsets/strength: when each cylinder fires in the cycle, and how hard
//   (uneven spacing and strength give the lumpy V8 burble)
//   thump: the low note of each firing (Hz)   crack: its sharp edge
//   clatter: diesel knock, a rattle after each firing
//   tone, open: the muffler's filter, and how far it opens with throttle and revs
//   drive: how hard the sound is squashed (rougher)   volume
// Electric motors have no cycle: a hum and a whine that rise with speed, and
// nothing at all when stopped.
export const ENGINES = {
  // Four cylinders: smooth and a little buzzy.
  everyday: {
    offsets: [0, 0.25, 0.5, 0.75], strength: [1, 0.93, 0.97, 0.9], thump: 95, crack: 0.35, clatter: 0,
    tone: 520, open: 1100, revTone: 0.09, drive: 1.6, volume: 0.85,
  },
  // Eight cylinders: lumpy, louder, brighter, opening right up at high revs.
  sports: {
    offsets: [0, 0.13, 0.245, 0.37, 0.5, 0.635, 0.745, 0.875], strength: [1, 0.82, 0.93, 0.78, 0.97, 0.85, 0.9, 0.8], thump: 70, crack: 0.62, clatter: 0,
    tone: 500, open: 1700, revTone: 0.16, drive: 2.6, volume: 1,
  },
  // Big six-cylinder diesel: deep, slow revving, rough, with knock.
  diesel: {
    offsets: [0, 0.165, 0.34, 0.5, 0.66, 0.835], strength: [1, 0.86, 0.95, 0.83, 0.98, 0.88], thump: 48, crack: 0.3, clatter: 0.75,
    tone: 300, open: 650, revTone: 0.12, drive: 3.4, volume: 1.15,
  },
  electric: { electric: true, volume: 1 },
};

// The engines as the sound thread makes them (engineWorklet.js), one firing
// at a time. A car's `sound` (garage.js) names one of these, with "+turbo" or
// "+super" (supercharger) added for a forced-induction engine.
//   offsets: when each cylinder fires in the cycle (two crank turns, 0..1);
//     strength: how hard (uneven spacing or strength: a V8's burble)
//   width: each pressure pulse (ms at 1700 rpm; narrower as revs rise)
//   crack: its sharp noisy edge   knock: diesel clatter just after
//   pipe: the exhaust pipe's echo (ms) and pipeFb how much comes back
//   bodyF/bodyQ/bodyMix: the silencer box's boom
//   tone/open/revTone: the silencer's filter, opening with throttle and revs
//   drive: how hard it's squashed (rougher)   rough: how uneven each firing is
//   intake/intakeF: induction roar   mech: valve ticking
//   pops/popRpm: crackles lifting off (about how many a second)   turbo/turboF/spool/bov: turbo
//   whistle, its pitch, where it comes in, its dump valve   super: whine
//   level: loudness   old: the simple sound used where the sound thread
//   isn't available (ENGINES above)   horn: which horn (HORNS)
const even = (n) => Array.from({ length: n }, (_, i) => i / n);
const ones = (n, wobble = 0.06) => Array.from({ length: n }, (_, i) => 1 - wobble * ((i * 7) % 5) / 4);
const layout = (o) => ({
  width: 1.8, crack: 0.35, knock: 0, pipe: 4, pipeFb: -0.45, bodyF: 100, bodyQ: 2, bodyMix: 0.5,
  tone: 520, open: 1100, revTone: 0.09, drive: 1.8, intake: 0.5, intakeF: 1800, mech: 0.4, rough: 0.05,
  pops: 0, popRpm: 3500, turbo: 0, turboF: 5000, spool: 2000, bov: 0, super: 0, superRatio: 0.32,
  level: 1, redline: 6500, old: "everyday", horn: "everyday",
  strength: ones(o.offsets.length), ...o,
});
export const ENGINE_LAYOUTS = {
  // Two cylinders (a little old Fiat): a putter.
  inline2: layout({ pops: 0, offsets: [0, 0.5], strength: [1, 0.9], width: 2.6, crack: 0.3, pipe: 3, bodyF: 90, bodyMix: 0.6, tone: 420, open: 900, drive: 2, intake: 0.4, mech: 0.6, rough: 0.12, level: 0.95 }),
  // Four in a row: everyday cars, a smooth buzz.
  inline4: layout({ pops: 0, offsets: even(4), width: 1.8, pipe: 4.2, bodyF: 110, intake: 0.55, level: 1 }),
  // The flat four (Subaru): its uneven exhaust pipes give the burbling rumble.
  boxer4: layout({ offsets: [0, 0.27, 0.5, 0.76], strength: [1, 0.78, 0.95, 0.8], width: 2, pipe: 4.6, bodyF: 85, bodyMix: 0.7, tone: 480, open: 1300, drive: 2.2, rough: 0.07, pops: 4, level: 1.05, old: "sports" }),
  // Five in a row (Audi): the warbling odd-numbered beat.
  inline5: layout({ offsets: even(5), strength: [1, 0.86, 0.96, 0.84, 0.93], width: 1.8, pipe: 4.5, bodyF: 95, bodyMix: 0.6, tone: 520, open: 1500, revTone: 0.12, drive: 2.2, pops: 3, level: 1.1, old: "sports", horn: "sports" }),
  // Six in a row: silky, rising to a smooth howl.
  inline6: layout({ offsets: even(6), width: 1.5, crack: 0.32, pipe: 3.6, bodyF: 120, tone: 600, open: 1500, revTone: 0.13, drive: 1.9, intake: 0.6, intakeF: 2100, rough: 0.03, pops: 1.5, level: 1.15, old: "sports", horn: "sports" }),
  // V6: a bit harder-edged than the straight six.
  v6: layout({ offsets: even(6), strength: [1, 0.9, 0.97, 0.88, 0.99, 0.9], width: 1.6, crack: 0.42, pipe: 3.8, bodyF: 110, bodyMix: 0.55, tone: 560, open: 1500, revTone: 0.13, drive: 2.1, pops: 1.5, level: 1.15, old: "sports", horn: "sports" }),
  // Flat six (Porsche): raspy and metallic, screaming to high revs.
  flat6: layout({ offsets: [0, 0.16, 0.335, 0.5, 0.66, 0.835], strength: [1, 0.86, 0.97, 0.85, 0.99, 0.89], width: 1.2, crack: 0.58, pipe: 3, bodyF: 140, bodyMix: 0.45, tone: 700, open: 2200, revTone: 0.2, drive: 2.6, intake: 0.85, intakeF: 2400, mech: 0.65, rough: 0.04, pops: 2.5, level: 0.95, old: "sports", horn: "sports" }),
  // The American V8 (cross-plane crank): each side's firings come unevenly,
  // the lumpy burble; deep and loud.
  v8: layout({ offsets: [0, 0.13, 0.245, 0.37, 0.5, 0.635, 0.745, 0.875], strength: [1, 0.8, 0.93, 0.76, 0.97, 0.83, 0.9, 0.78], width: 2.2, crack: 0.5, pipe: 5, bodyF: 72, bodyMix: 0.8, tone: 470, open: 1600, revTone: 0.15, drive: 2.6, intake: 0.5, intakeF: 1500, rough: 0.08, pops: 5, popRpm: 3000, level: 1.05, old: "sports", horn: "sports" }),
  // The flat-plane V8 (Ferrari, McLaren): evenly fired, a hard high shriek.
  v8flat: layout({ offsets: even(8), strength: ones(8, 0.04), width: 1.3, crack: 0.6, pipe: 3.2, bodyF: 130, bodyMix: 0.45, tone: 650, open: 2400, revTone: 0.22, drive: 2.8, intake: 0.8, intakeF: 2300, mech: 0.5, rough: 0.03, pops: 4, level: 0.95, old: "sports", horn: "sports" }),
  // V10: the odd firing gaps give the ripping, wailing note (Lamborghini, Audi, Lexus).
  v10: layout({ offsets: [0, 0.075, 0.2, 0.275, 0.4, 0.475, 0.6, 0.675, 0.8, 0.875], strength: ones(10, 0.05), width: 1.2, crack: 0.6, pipe: 3, bodyF: 140, bodyMix: 0.45, tone: 700, open: 2600, revTone: 0.22, drive: 2.8, intake: 0.9, intakeF: 2500, mech: 0.5, rough: 0.03, pops: 3, level: 0.95, old: "sports", horn: "sports" }),
  // V12 (and the flat twelve): smooth, many-voiced, a high howl.
  v12: layout({ offsets: even(12), strength: ones(12, 0.03), width: 1, crack: 0.45, pipe: 2.8, bodyF: 150, bodyMix: 0.4, tone: 750, open: 2600, revTone: 0.2, drive: 2.2, intake: 1, intakeF: 2600, mech: 0.5, rough: 0.02, pops: 1.5, level: 0.95, old: "sports", horn: "sports" }),
  // W16 (Bugatti): a deep, smooth roar under four turbos.
  w16: layout({ offsets: even(16), strength: ones(16, 0.03), width: 0.9, crack: 0.3, pipe: 4.5, bodyF: 90, bodyMix: 0.55, tone: 520, open: 1500, revTone: 0.1, drive: 2, intake: 0.6, rough: 0.02, pops: 0.5, turbo: 1.2, turboF: 4200, spool: 2200, bov: 0.8, level: 1.2, old: "sports", horn: "sports" }),
  // Rotary (Mazda): no valves, just a sharp, buzzing "brap" and lots of pops.
  rotary: layout({ offsets: even(4), width: 0.9, crack: 0.9, pipe: 2.6, bodyF: 160, bodyMix: 0.4, tone: 900, open: 2600, revTone: 0.25, drive: 3.2, intake: 1, intakeF: 2600, mech: 0.05, rough: 0.1, pops: 8, popRpm: 3000, level: 0.9, old: "sports", horn: "sports" }),
  // Big six-cylinder diesel (buses, lorries): deep, slow, knocking, turbo.
  diesel: layout({ offsets: [0, 0.165, 0.34, 0.5, 0.66, 0.835], strength: [1, 0.86, 0.95, 0.83, 0.98, 0.88], width: 3, crack: 0.25, knock: 0.8, pipe: 6, bodyF: 55, bodyMix: 0.7, tone: 300, open: 650, revTone: 0.12, drive: 3, intake: 0.3, intakeF: 1200, mech: 0.3, rough: 0.06, pops: 0, turbo: 0.8, turboF: 3800, spool: 1200, level: 1.05, redline: 3200, old: "diesel", horn: "diesel" }),
  // A car's four-cylinder diesel: clattery at tick-over, turbo.
  diesel4: layout({ offsets: even(4), width: 2.6, crack: 0.25, knock: 0.9, pipe: 4.5, bodyF: 75, bodyMix: 0.6, tone: 380, open: 800, revTone: 0.1, drive: 2.6, intake: 0.35, mech: 0.3, rough: 0.08, pops: 0, turbo: 0.6, turboF: 4200, spool: 1500, level: 1, redline: 4500, old: "diesel", horn: "everyday" }),
  // (No engine to hear: an electric car passing still has its tyres.)
  electric: layout({ offsets: [0], strength: [0], level: 0, pops: 0 }),
};
// The garage's names for the plain kinds.
const LAYOUT_OF = { everyday: "inline4", sports: "v8", diesel: "diesel", electric: "electric" };
const FORCED = {
  turbo: { turbo: 1, turboF: 5200, spool: 2200, bov: 1, pops: 2 },
  super: { super: 1 },
};
// A car's `sound` ("v8+super", say) as a layout.
export function engineLayout(sound) {
  const [base, ...extras] = String(sound ?? "everyday").split("+");
  let l = ENGINE_LAYOUTS[LAYOUT_OF[base] ?? base] ?? ENGINE_LAYOUTS.inline4;
  for (const x of extras) if (FORCED[x]) l = { ...l, ...FORCED[x], turbo: Math.max(l.turbo, FORCED[x].turbo ?? 0), pops: Math.max(l.pops, FORCED[x].pops ?? 0) };
  return l;
}

// One full engine cycle (two crank turns) at 1000 rpm for an engine above.
function engineCycle(ctx, e) {
  const cycle = 0.12;
  const len = Math.floor(ctx.sampleRate * cycle);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  e.offsets.forEach((offset, k) => {
    const start = Math.floor(offset * len);
    for (let i = 0; i < len * 0.12; i++) {
      const t = i / ctx.sampleRate;
      const env = Math.exp(-t * 260) * e.strength[k];
      const thump = Math.sin(2 * Math.PI * e.thump * t) * 0.9;
      const crack = (Math.random() * 2 - 1) * e.crack * Math.exp(-t * 900);
      // Diesel knock: a second, rattly burst just after the firing.
      const knock = e.clatter ? (Math.random() * 2 - 1) * e.clatter * Math.exp(-Math.abs(t - 0.004) * 1400) : 0;
      d[(start + i) % len] += (thump + crack + knock) * env;
    }
  });
  return buf;
}

// Squashes the sound: `drive` higher is rougher.
function shaperCurve(drive) {
  const curve = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) curve[i] = Math.tanh((i / 512 - 1) * drive);
  return curve;
}

// The engine's volume (on the sound thread); the passing car's, close by;
// how far off you can hear one (m); its gearbox (km/h where each gear starts).
const ENGINE_GAIN = 0.4;
const PASS_GAIN = 0.3;
const PASS_RANGE = 60;
const PASS_GEARS = [0, 18, 38, 62, 92, 130, 999];

// Two-note horns, by kind of vehicle (Hz): lorries and buses have deep ones.
const HORNS = { everyday: [415, 520], sports: [470, 590], diesel: [262, 330], electric: [415, 520] };

export class GameAudio {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.engine = "sports"; // which engine the car you drive has (a garage `sound`)
    this.layout = engineLayout(this.engine);
    this.oldKind = "sports"; // (its simple sound: a key of ENGINES)
    this.gear = 1;
    this.shift = 0; // seconds left of a gear change's moment off the power
    this.near = null; // the passing car you can hear: { car, d, ... }
    this.hornOn = false;
    this.targets = {};
    this.pitch = 1; // below 1 in slow motion (finishShow.js): the engine sounds lower
  }

  start() {
    if (this.ctx) {
      if (this.ctx.state !== "running") this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 3;
    this.master = ctx.createGain();
    this.master.gain.value = this.enabled && !this.paused ? 0.9 : 0;
    this.master.connect(comp).connect(ctx.destination);
    // (The voice goes in here, past the volume above: that is turned right down
    // while a panel is open, and the teacher speaks over the one at the end of a lesson.)
    this.voiceOut = comp;
    // Stop all sound when the game goes into the background.
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) ctx.suspend();
      else ctx.resume();
    });

    const white = noiseBuffer(ctx, 2);
    const brown = noiseBuffer(ctx, 3, true);
    const loop = (buffer, rate = 1) => {
      const s = ctx.createBufferSource();
      s.buffer = buffer;
      s.loop = true;
      s.playbackRate.value = rate;
      s.start();
      return s;
    };
    const filter = (type, freq, q = 0.7) => {
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      return f;
    };
    const gain = (v = 0) => {
      const g = ctx.createGain();
      g.gain.value = v;
      return g;
    };

    // --- Engine: one pulse loop, played faster as the revs rise ---------------
    // (Its cycle is swapped for the kind of vehicle, see setEngine.)
    this.cycles = {};
    this.engineTone = filter("lowpass", 900, 1.2);
    this.shaper = ctx.createWaveShaper();
    this.engineGain = gain(0);
    this.engineTone.connect(this.shaper).connect(this.engineGain).connect(this.master);
    this.engineSrc = null;
    // Electric motor: a low hum and a higher whine, both rising with speed.
    this.hum = ctx.createOscillator();
    this.hum.type = "sine";
    this.whine = ctx.createOscillator();
    this.whine.type = "triangle";
    this.humGain = gain(0);
    this.whineGain = gain(0);
    const motorTone = filter("lowpass", 2600, 0.8);
    this.hum.connect(this.humGain).connect(motorTone);
    this.whine.connect(this.whineGain).connect(motorTone);
    motorTone.connect(this.master);
    this.hum.start();
    this.whine.start();
    this._loop = loop;
    this.setEngine(this.engine, true);
    // The engine made one firing at a time on the sound thread, where the
    // browser can (it replaces the simple one above once it's ready), and a
    // second one for the passing car nearest you, placed left or right.
    if (ctx.audioWorklet && window.AudioWorkletNode) {
      ctx.audioWorklet
        .addModule(engineWorkletUrl)
        .then(() => {
          const node = () => new AudioWorkletNode(ctx, "engine", { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [1] });
          this.engineNode = node();
          this.engineNode.connect(this.master);
          this.passNode = node();
          this.passPan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
          if (this.passPan) this.passNode.connect(this.passPan).connect(this.master);
          else this.passNode.connect(this.master);
          this._sendLayout(this.engineNode, this.layout);
          this.worklet = true;
          // (The simple engine goes quiet.)
          this.engineGain.gain.cancelScheduledValues(ctx.currentTime);
          this.engineGain.gain.value = 0;
        })
        .catch((err) => console.warn("engine sound: using the simple one", err));
    }

    // --- Horn: two notes through a filter, silent until pressed --------------
    this.hornNotes = [ctx.createOscillator(), ctx.createOscillator()];
    this.hornGain = gain(0);
    const hornTone = filter("lowpass", 2400, 1);
    for (const o of this.hornNotes) {
      o.type = "square";
      o.connect(hornTone);
      o.start();
    }
    hornTone.connect(this.hornGain).connect(this.master);
    this._hornPitch();

    // --- Car noises ---------------------------------------------------------------
    this.tyreGain = gain(0);
    loop(white).connect(filter("bandpass", 1500, 2.5)).connect(this.tyreGain).connect(this.master);
    this.roadGain = gain(0);
    loop(brown).connect(filter("lowpass", 260)).connect(this.roadGain).connect(this.master);
    // Metal grinding along a wall.
    this.scrapeGain = gain(0);
    loop(white, 1.3).connect(filter("bandpass", 2600, 3)).connect(filter("highpass", 1100)).connect(this.scrapeGain).connect(this.master);

    this.white = white;
    this.brown = brown;
  }

  setEnabled(on) {
    this.enabled = on;
    this._applyVolume();
  }

  // The kind of engine sound (a key of ENGINES), for the vehicle you drive.
  // Can be called before the first tap; it is used once sound starts.
  setEngine(kind, force = false) {
    kind ??= "everyday";
    if (kind === this.engine && !force) return;
    this.engine = kind;
    this.layout = engineLayout(kind);
    this.oldKind = this.layout === ENGINE_LAYOUTS.electric || kind === "electric" ? "electric" : this.layout.old;
    if (this.engineNode) this._sendLayout(this.engineNode, this.layout);
    if (!this.ctx) return;
    kind = this.oldKind;
    const e = ENGINES[kind];
    // A new looping source with this engine's cycle (a playing source's
    // sound can't be swapped).
    if (this.engineSrc) {
      this.engineSrc.stop();
      this.engineSrc.disconnect();
      this.engineSrc = null;
    }
    if (!e.electric && !this.worklet) {
      this.cycles[kind] ??= engineCycle(this.ctx, e);
      this.engineSrc = this._loop(this.cycles[kind]);
      this.engineSrc.connect(this.engineTone);
      this.shaper.curve = shaperCurve(e.drive);
    }
    this._hornPitch();
  }

  _hornPitch() {
    if (!this.hornNotes) return;
    const [a, b] = HORNS[this.layout.horn] ?? HORNS.everyday;
    this.hornNotes[0].frequency.value = a;
    this.hornNotes[1].frequency.value = b;
  }

  // Held down: the horn sounds.
  setHorn(on) {
    if (on === this.hornOn) return;
    this.hornOn = on;
    if (this.ctx) this._set(this.hornGain.gain, on ? 0.16 : 0, on ? 0.01 : 0.03);
  }

  // Silence everything while a menu is open (the game is paused then).
  setPaused(paused) {
    if (this.paused === paused) return;
    this.paused = paused;
    this._applyVolume();
  }

  _applyVolume() {
    if (this.master) this.master.gain.setTargetAtTime(this.enabled && !this.paused ? 0.9 : 0, this.ctx.currentTime, 0.08);
  }

  // Aboard a plane: how loud its engines are, 0 to 1 (and softer, duller, in
  // the cabin). Made the first time it's needed.
  setJet(level, inside) {
    if (!this.ctx || (!this.jet && !level)) return;
    if (!this.jet) {
      const ctx = this.ctx;
      const src = (buffer, rate) => {
        const s = ctx.createBufferSource();
        s.buffer = buffer;
        s.loop = true;
        s.playbackRate.value = rate;
        s.start();
        return s;
      };
      const tone = ctx.createBiquadFilter();
      tone.type = "lowpass";
      const gain = ctx.createGain();
      gain.gain.value = 0;
      const whine = ctx.createOscillator();
      whine.type = "triangle";
      const whineGain = ctx.createGain();
      whineGain.gain.value = 0;
      src(noiseBuffer(ctx, 3, true), 1).connect(tone);
      const hiss = ctx.createGain();
      hiss.gain.value = 0.25;
      src(noiseBuffer(ctx, 2), 0.8).connect(hiss).connect(tone);
      tone.connect(gain).connect(this.master);
      whine.connect(whineGain).connect(this.master);
      whine.start();
      this.jet = { tone, gain, whine, whineGain };
    }
    const j = this.jet;
    this._set(j.tone.frequency, (inside ? 260 : 620) + level * (inside ? 420 : 1300), 0.4);
    this._set(j.gain.gain, level * (inside ? 0.42 : 0.5), 0.35);
    this._set(j.whine.frequency, 300 + level * 620, 0.6);
    this._set(j.whineGain.gain, level * (inside ? 0.006 : 0.014), 0.4);
  }

  _set(param, value, time = 0.08) {
    param.setTargetAtTime(value, this.ctx.currentTime, time);
  }

  // Short one-off noise burst through a filter, e.g. crashes and splashes.
  _burst(type, freq, volume, decay, buffer = this.white, delay = 0) {
    const ctx = this.ctx;
    const s = ctx.createBufferSource();
    s.buffer = buffer;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = ctx.createGain();
    const now = ctx.currentTime + delay;
    g.gain.setValueAtTime(volume, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + decay);
    s.connect(f).connect(g).connect(this.master);
    s.start(now, Math.random());
    s.stop(now + decay + 0.05);
  }

  // A thump, crumpling metal, a rattle of bits giving way and, for big
  // hits, a tinkle of glass.
  crash(strength) {
    if (!this.ctx) return;
    const s = clamp(strength, 0, 1);
    this._burst("lowpass", 240, 1.3 * s, 0.4, this.brown);
    this._burst("bandpass", 1200, 0.8 * s, 0.45);
    const bits = 2 + Math.round(s * 6);
    for (let i = 0; i < bits; i++) {
      this._burst("bandpass", 1700 + Math.random() * 2800, (0.3 + Math.random() * 0.25) * s, 0.05 + Math.random() * 0.12, this.white, 0.015 + i * (0.02 + Math.random() * 0.035));
    }
    if (s > 0.55) {
      for (let i = 0; i < 6; i++) this._burst("bandpass", 5200 + Math.random() * 3000, 0.12 * s, 0.08 + Math.random() * 0.1, this.white, 0.05 + Math.random() * 0.45);
    }
  }

  // A far-off blast (a volcano): a deep thump that rolls on.
  boom(loud) {
    if (!this.ctx) return;
    this._burst("lowpass", 90, 2.2 * loud, 2.4, this.brown);
    this._burst("lowpass", 320, 0.9 * loud, 0.8, this.brown);
    for (let i = 0; i < 4; i++) this._burst("lowpass", 120 + Math.random() * 120, 0.8 * loud, 0.9, this.brown, 0.3 + i * 0.35 + Math.random() * 0.2);
  }

  // The ground rumbling near a volcano, 0 to 1.
  setRumble(level) {
    if (!this.ctx || (!this.rumble && level < 0.01)) return;
    if (!this.rumble) {
      const s = this.ctx.createBufferSource();
      s.buffer = this.brown;
      s.loop = true;
      s.playbackRate.value = 0.55;
      const f = this.ctx.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.value = 140;
      this.rumble = this.ctx.createGain();
      this.rumble.gain.value = 0;
      s.connect(f).connect(this.rumble).connect(this.master);
      s.start();
    }
    this._set(this.rumble.gain, level * 1.5, 0.4);
  }

  // The fire crew's water hissing on the lava (volcanoRescue.js), 0 to 1.
  setSpray(level) {
    if (!this.ctx || (!this.spray && level < 0.01)) return;
    if (!this.spray) {
      const s = this.ctx.createBufferSource();
      s.buffer = this.white;
      s.loop = true;
      const f = this.ctx.createBiquadFilter();
      f.type = "bandpass";
      f.frequency.value = 3200;
      f.Q.value = 0.5;
      this.spray = this.ctx.createGain();
      this.spray.gain.value = 0;
      s.connect(f).connect(this.spray).connect(this.master);
      s.start();
    }
    this._set(this.spray.gain, level * 0.3, 0.25);
  }

  // An emergency vehicle's siren: how loud (0 to 1), and from where (-1 left, 1 right).
  setSiren(level, pan = 0) {
    if (!this.ctx || (!this.siren && level < 0.01)) return;
    const { ctx } = this;
    if (!this.siren) {
      // Two notes sliding up and down, quicker by turns, through a narrow filter.
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = 960;
      const wail = ctx.createOscillator();
      wail.type = "triangle";
      wail.frequency.value = 0.34;
      const depth = ctx.createGain();
      depth.gain.value = 330;
      wail.connect(depth).connect(o.frequency);
      const f = ctx.createBiquadFilter();
      f.type = "bandpass";
      f.frequency.value = 1250;
      f.Q.value = 0.9;
      const g = ctx.createGain();
      g.gain.value = 0;
      const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      o.connect(f).connect(g);
      if (p) g.connect(p).connect(this.master);
      else g.connect(this.master);
      o.start();
      wail.start();
      this.siren = { g, p };
    }
    this._set(this.siren.g.gain, level * 0.3, 0.12);
    if (this.siren.p) this._set(this.siren.p.pan, clamp(pan, -1, 1), 0.12);
  }

  splash() {
    if (!this.ctx) return;
    this._burst("lowpass", 1200, 1, 1.4);
  }

  // Where a one-off sound goes: `volume` loud, from the left (-1) to the right (1).
  _from(volume, pan) {
    const g = this.ctx.createGain();
    g.gain.value = volume;
    if (this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner();
      p.pan.value = clamp(pan, -1, 1);
      g.connect(p).connect(this.master);
    } else g.connect(this.master);
    return g;
  }

  // The Christmas elf giggling (world/elf.js): a run of squeaky "hee"s,
  // falling a little, each a buzz shaped by a few resonances (as a mouth does)
  // with a puff of breath before it.
  giggle(volume = 1, pan = 0) {
    if (!this.ctx || volume < 0.01) return;
    const ctx = this.ctx;
    const out = this._from(volume, pan);
    const n = 5 + Math.floor(Math.random() * 4);
    const base = 560 + Math.random() * 140;
    for (let i = 0; i < n; i++) {
      const t = ctx.currentTime + 0.03 + i * 0.125 + Math.random() * 0.02;
      const f = base * (1.28 - (i / n) * 0.4) * (i % 2 ? 0.94 : 1);
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.setValueAtTime(f * 0.92, t);
      o.frequency.linearRampToValueAtTime(f * 1.12, t + 0.035);
      o.frequency.linearRampToValueAtTime(f * 0.86, t + 0.1);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.exponentialRampToValueAtTime(0.9, t + 0.018);
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.105);
      for (const [freq, q, k] of [[620, 3, 0.8], [2700, 7, 1], [3600, 9, 0.45]]) {
        const b = ctx.createBiquadFilter();
        b.type = "bandpass";
        b.frequency.value = freq;
        b.Q.value = q;
        const g = ctx.createGain();
        g.gain.value = k;
        o.connect(b).connect(g).connect(env);
      }
      env.connect(out);
      o.start(t);
      o.stop(t + 0.12);
      const s = ctx.createBufferSource();
      s.buffer = this.white;
      const h = ctx.createBiquadFilter();
      h.type = "bandpass";
      h.frequency.value = 2900;
      const hg = ctx.createGain();
      hg.gain.setValueAtTime(0.07, t - 0.015);
      hg.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
      s.connect(h).connect(hg).connect(out);
      s.start(t - 0.015, Math.random());
      s.stop(t + 0.05);
    }
  }

  // ...and snoring: a rattly breath in, a whistle out.
  snore(volume = 1, pan = 0) {
    if (!this.ctx || volume < 0.01) return;
    const ctx = this.ctx;
    const out = this._from(volume, pan);
    const t = ctx.currentTime + 0.02;
    const s = ctx.createBufferSource();
    s.buffer = this.brown;
    const f = ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = 420;
    f.Q.value = 2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    for (let k = 0; k < 14; k++) g.gain.linearRampToValueAtTime((k % 2 ? 0.15 : 1.1) * Math.sin(((k + 1) / 15) * Math.PI), t + (k + 1) * 0.06);
    g.gain.linearRampToValueAtTime(0.0001, t + 0.95);
    s.connect(f).connect(g).connect(out);
    s.start(t, Math.random());
    s.stop(t + 1);
    const o = ctx.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(760, t + 1.15);
    o.frequency.linearRampToValueAtTime(1250, t + 1.6);
    o.frequency.linearRampToValueAtTime(820, t + 2.1);
    const w = ctx.createGain();
    w.gain.setValueAtTime(0.0001, t + 1.15);
    w.gain.linearRampToValueAtTime(0.12, t + 1.4);
    w.gain.linearRampToValueAtTime(0.0001, t + 2.1);
    o.connect(w).connect(out);
    o.start(t + 1.15);
    o.stop(t + 2.15);
  }

  // A speed camera taking your picture: a sharp click and the shutter just after.
  shutter() {
    if (!this.ctx) return;
    this._burst("highpass", 2600, 0.45, 0.03);
    this._burst("bandpass", 1700, 0.3, 0.06, this.white, 0.075);
  }

  // A short beep for the drag strip's start lights: lower for each amber,
  // higher and longer for green.
  beep(high = false) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = "square";
    o.frequency.value = high ? 1320 : 660;
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = 2600;
    const g = ctx.createGain();
    const now = ctx.currentTime;
    const len = high ? 0.42 : 0.16;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.16, now + 0.01);
    g.gain.setValueAtTime(0.16, now + len - 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, now + len);
    o.connect(f).connect(g).connect(this.master);
    o.start(now);
    o.stop(now + len + 0.02);
  }

  // A note that rings (or not) and dies away: for the little shop sounds.
  _note(type, from, to, volume, len, delay = 0) {
    const ctx = this.ctx;
    const at = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(from, at);
    o.frequency.exponentialRampToValueAtTime(to, at + len);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(volume, at + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    o.connect(g).connect(this.master);
    o.start(at);
    o.stop(at + len + 0.02);
  }

  // In the big shops: the till, the toy train's whistle, the puppies.
  ding() {
    if (!this.ctx) return;
    this._note("sine", 1568, 1568, 0.2, 0.5);
    this._note("sine", 2093, 2093, 0.2, 0.9, 0.12);
  }

  toot() {
    if (!this.ctx) return;
    for (const [at, len] of [[0, 0.22], [0.32, 0.5]]) for (const f of [740, 932]) this._note("triangle", f, f * 0.98, 0.12, len, at);
  }

  // A cow, and a sheep, across a field (farmLife.js).
  moo(volume) {
    if (!this.ctx) return;
    this._note("sawtooth", 118, 92, 0.1 * volume, 1.5);
    this._note("triangle", 236, 176, 0.14 * volume, 1.4, 0.04);
  }

  baa(volume) {
    if (!this.ctx) return;
    for (let k = 0; k < 6; k++) this._note("sawtooth", 430 - k * 14, 380 - k * 14, 0.07 * volume, 0.11, k * 0.1);
  }

  // The fair's organ and the parade's band, a note and a drum at a time, and
  // fireworks (eventLife.js).
  note(type, freq, volume, len) {
    if (this.ctx) this._note(type, freq, freq, volume, len);
  }

  drum(volume, high) {
    if (!this.ctx) return;
    if (high) this._burst("highpass", 2600, 0.22 * volume, 0.07);
    else this._note("sine", 120, 52, 0.7 * volume, 0.16);
  }

  bang(volume, crackle) {
    if (!this.ctx) return;
    this._burst("lowpass", 210, 1.5 * volume, 0.9, this.brown);
    this._burst("lowpass", 900, 0.3 * volume, 0.22);
    if (crackle) for (let i = 0; i < 14; i++) this._burst("bandpass", 2800 + Math.random() * 2600, 0.09 * volume, 0.04, this.white, 0.45 + Math.random() * 1.1);
  }

  // The zoo's animals (zooLife.js).
  zoo(kind, volume) {
    if (!this.ctx) return;
    const v = volume * 0.16;
    if (kind === "lion" || kind === "tiger" || kind === "bear") {
      this._note("sawtooth", 130, 58, v, 1.3);
      this._note("square", 71, 44, v * 0.5, 1.5, 0.05);
      this._burst("lowpass", 420, v * 1.6, 1.1, this.white, 0.05);
    } else if (kind === "elephant") {
      this._note("sawtooth", 420, 760, v * 0.7, 0.35);
      this._note("sawtooth", 760, 520, v * 0.7, 0.8, 0.33);
    } else if (kind === "hippo" || kind === "rhino") {
      for (let k = 0; k < 4; k++) this._note("sawtooth", 95, 66, v, 0.2, k * 0.27);
    } else if (kind === "penguin" || kind === "flamingo") {
      for (let k = 0; k < 5; k++) this._note("sawtooth", 520 + (k % 2) * 90, 430, v * 0.4, 0.13, k * 0.17);
    } else if (kind === "zebra" || kind === "camel") {
      for (let k = 0; k < 4; k++) this._note("sawtooth", k % 2 ? 360 : 620, k % 2 ? 300 : 480, v * 0.4, 0.2, k * 0.2);
    }
  }

  woof() {
    if (!this.ctx) return;
    for (const at of [0, 0.28, 0.75]) {
      this._note("sawtooth", 620, 260, 0.14, 0.13, at);
      this._burst("bandpass", 900, 0.25, 0.07, this.white, at);
    }
  }

  // One pip of the parking sensors (parking.js), `len` seconds long: back to
  // back they make the steady tone when you're very close.
  parkBeep(len = 0.07) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = "sine";
    o.frequency.value = 1900;
    const g = ctx.createGain();
    const now = ctx.currentTime;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.12, now + 0.008);
    g.gain.setValueAtTime(0.12, now + len - 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, now + len);
    o.connect(g).connect(this.master);
    o.start(now);
    o.stop(now + len + 0.02);
  }

  _sendLayout(node, layout, redline) {
    node.port.postMessage({ layout: { ...layout, redline: redline ?? layout.redline } });
  }

  // The passing car nearest you: its engine and tyres, louder as it nears,
  // left or right, higher coming and lower going (the Doppler effect).
  // Called every frame: cars (each with x, z, yaw, speed); cam: where you're
  // listening from { x, z, rx, rz } (rx, rz: the way to your right);
  // soundOf(car): that car's garage `sound`.
  updatePassing(dt, cars, cam, inCabin, soundOf) {
    if (!this.passNode || this.ctx.state !== "running" || dt <= 0) return;
    const P = this.passNode.parameters;
    const lv = this._lp ? [(cam.x - this._lp[0]) / dt, (cam.z - this._lp[1]) / dt] : [0, 0];
    this._lp = [cam.x, cam.z];
    let best = null;
    let bd = PASS_RANGE;
    for (const c of cars) {
      if (c.unseen || !(c.speed >= 0.5)) continue; // (parked cars have no speed)
      const dx = c.x - cam.x;
      const dz = c.z - cam.z;
      if (Math.abs(dx) > PASS_RANGE || Math.abs(dz) > PASS_RANGE) continue;
      const d = Math.hypot(dx, dz);
      if (d < bd) {
        bd = d;
        best = c;
      }
    }
    let n = this.near;
    // (The one you're hearing stays until another's clearly nearer.)
    if (n && best && n.car !== best && !n.car.unseen && n.car.speed >= 0.5 && n.car.speed === n.car.speed) {
      const od = Math.hypot(n.car.x - cam.x, n.car.z - cam.z);
      if (od < PASS_RANGE && bd > od - 6) best = n.car;
    }
    if (!best) {
      this.near = null;
      this._set(P.get("gain"), 0, 0.3);
      return;
    }
    if (!n || n.car !== best) {
      const layout = engineLayout(soundOf(best));
      n = this.near = { car: best, speed: best.speed, acc: 0, layout };
      this._sendLayout(this.passNode, layout);
    }
    const c = best;
    const dx = c.x - cam.x;
    const dz = c.z - cam.z;
    const d = Math.max(1, Math.hypot(dx, dz));
    n.acc += ((c.speed - n.speed) / dt - n.acc) * Math.min(1, dt * 3);
    n.speed = c.speed;
    // Its revs, from a simple gearbox.
    const kmh = c.speed * 3.6;
    let g = 0;
    while (g < PASS_GEARS.length - 2 && kmh > PASS_GEARS[g + 1]) g++;
    const f = clamp((kmh - PASS_GEARS[g]) / (PASS_GEARS[g + 1] - PASS_GEARS[g]), 0, 1);
    const scale = clamp(n.layout.redline / 6500, 0.55, 1.25);
    let rpm = (g === 0 ? 900 + f * 2600 : 1600 + f * 2000) * scale;
    // Coming towards you it sounds higher, going away lower.
    const vr = (Math.sin(c.yaw) * c.speed - lv[0]) * (dx / d) + (Math.cos(c.yaw) * c.speed - lv[1]) * (dz / d);
    const doppler = clamp(343 / (343 + vr), 0.8, 1.25);
    rpm *= doppler * this.pitch;
    if (!Number.isFinite(rpm)) return;
    const load = n.acc < -0.6 ? 0 : clamp(0.3 + n.acc * 0.3, 0, 1);
    const near = Math.min(1, 7 / d) * (1 - d / PASS_RANGE);
    this._set(P.get("rpm"), rpm, 0.05);
    this._set(P.get("load"), load, 0.1);
    this._set(P.get("gain"), PASS_GAIN * near * (inCabin ? 0.55 : 1), 0.06);
    this._set(P.get("muffle"), clamp((d / PASS_RANGE) * 0.8 + (inCabin ? 0.35 : 0), 0, 0.9), 0.1);
    this._set(P.get("road"), clamp(c.speed / 20, 0, 1.2), 0.1);
    if (this.passPan) this._set(this.passPan.pan, clamp((dx * cam.rx + dz * cam.rz) / d, -1, 1) * 0.8, 0.05);
  }

  // What the engine should sound like now, for the engine kind in use:
  // playback rate and filter of the cycle, and volumes (Hz and gains for an
  // electric motor). Kept apart from update() so it can be checked without
  // a sound card (the test browser plays nothing).
  // (Written into `out`, so nothing new is made every frame.)
  engineTargets(car, driving, inCabin, out = {}) {
    const e = ENGINES[this.oldKind];
    const speed = car ? car.speed : 0;
    const load = car ? car.throttle : 0;
    const cabin = inCabin ? 0.8 : 1;
    if (e.electric) {
      // No idle: silent standing still, a hum and a rising whine on the move,
      // louder while pulling.
      const on = driving ? clamp(speed / 1.5, 0, 1) : 0;
      out.rate = 1;
      out.tone = 0;
      out.gain = 0;
      out.hum = 55 + speed * 7;
      out.humGain = on * (0.05 + load * 0.07) * cabin;
      out.whine = 240 + speed * 46;
      out.whineGain = on * (0.012 + load * 0.035 + clamp(speed / 40, 0, 1) * 0.015) * cabin;
      return out;
    }
    // Off once you've got out; only a quiet tick-over when sitting still;
    // louder and brighter with throttle and revs.
    const rpm = car ? car.rpm : 0;
    const idle = !driving ? 0 : 0.035 + clamp(speed / 6, 0, 1) * 0.11;
    out.rate = Math.max(0.5, rpm / 1000);
    out.tone = e.tone + load * e.open + rpm * e.revTone;
    out.gain = driving ? (idle + load * 0.3) * e.volume * cabin : 0;
    out.hum = 55;
    out.humGain = 0;
    out.whine = 240;
    out.whineGain = 0;
    return out;
  }

  // Called every frame. `car` is the vehicle (or null when walking);
  // `engineOff`: out of fuel, so the engine is silent (the tyres aren't).
  update(dt, { car, onFoot, inCabin, engineOff = false }) {
    if (!this.ctx || this.ctx.state !== "running") return;
    const speed = car ? car.speed : 0;
    const driving = car && !onFoot;

    const t = this.engineTargets(car, driving && !engineOff, inCabin, this.targets);
    const p = this.pitch;
    if (this.engineSrc) this._set(this.engineSrc.playbackRate, t.rate * p, 0.05);
    this._set(this.engineTone.frequency, (t.tone || 400) * p);
    this._set(this.engineGain.gain, this.worklet ? 0 : t.gain, 0.12);
    if (this.engineNode) {
      const L = this.layout;
      const red = car?.redline ?? L.redline;
      if (this._red !== red || this._sent !== L) {
        this._red = red;
        this._sent = L;
        this._sendLayout(this.engineNode, L, red);
      }
      // Changing up under power: a moment off the throttle (the revs drop).
      const gear = car ? car.gear : 1;
      if (gear > this.gear && car.throttle > 0.3) this.shift = 0.13;
      this.gear = gear;
      this.shift = Math.max(0, this.shift - dt);
      const on = driving && !engineOff && L !== ENGINE_LAYOUTS.electric;
      const P = this.engineNode.parameters;
      this._set(P.get("rpm"), (car ? car.rpm : 900) * p, 0.03);
      this._set(P.get("load"), car ? car.throttle * (this.shift > 0 ? 0.06 : 1) : 0, this.shift > 0 ? 0.015 : 0.04);
      this._set(P.get("gain"), on ? ENGINE_GAIN * (inCabin ? 0.85 : 1) : 0, on ? 0.08 : 0.25);
      this._set(P.get("muffle"), inCabin ? 0.45 : 0, 0.1);
    }
    this._set(this.hum.frequency, t.hum * p, 0.05);
    this._set(this.whine.frequency, t.whine * p, 0.05);
    this._set(this.humGain.gain, t.humGain, 0.1);
    this._set(this.whineGain.gain, t.whineGain, 0.1);

    // Tyres: squeal when sliding sideways, and when spinning or locking
    // (the same scrub that makes smoke and skid marks).
    const slip = car ? clamp((car.slip - 0.1) * 4, 0, 1) : 0;
    const scrub = car ? clamp((car.scrub - 0.25) * 1.6, 0, 1) : 0;
    this._set(this.tyreGain.gain, driving && car.grounded ? Math.max(slip * 0.22 * clamp(speed / 8, 0, 1), scrub * 0.16) : 0);
    this._set(this.scrapeGain.gain, driving ? car.scrape * (0.3 + Math.random() * 0.15) : 0, 0.03);
    this._set(this.roadGain.gain, driving && car.grounded ? clamp(speed / 40, 0, 1) * 0.35 : 0);
  }
}
