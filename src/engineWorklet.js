// The engine sound, made one cylinder firing at a time (an AudioWorklet: it
// runs on the sound thread, sample by sample). See audio.js ENGINE_LAYOUTS
// for what each setting means; audio.js sends a layout as a message and sets
// the revs, throttle and volume as parameters every frame.
//
// Each firing is a short pressure pulse (a half-sine then a dip), with a
// crack of noise and, for diesels, a knock just after. The pulses run down
// an exhaust pipe (a delay line with an inverting echo: the pipe's own notes,
// which don't change with the revs, unlike the firing note) and a silencer
// box (a resonance and a filter that opens with throttle). Then the intake's
// hiss, the valves' ticking, a turbo's whistle and its "pssht" when you lift
// off, a supercharger's whine, crackles from the exhaust when lifting off at
// high revs, the rev limiter's stutter, and tyre roar (for passing cars).
// Every firing is a little different in strength and timing, more so at
// tick-over: real engines are never perfectly even.

const TAU = Math.PI * 2;
const MAX_PULSES = 64;

class Biquad {
  constructor() {
    this.b0 = 1;
    this.b1 = this.b2 = this.a1 = this.a2 = 0;
    this.x1 = this.x2 = this.y1 = this.y2 = 0;
  }
  // type: "lp", "hp" or "bp" (band-pass, 0 dB at its peak).
  set(type, f, q) {
    f = Math.min(Math.max(f, 10), sampleRate * 0.45);
    const w = (TAU * f) / sampleRate;
    const c = Math.cos(w);
    const al = Math.sin(w) / (2 * q);
    const a0 = 1 + al;
    let b0, b1, b2;
    if (type === "lp") {
      b0 = (1 - c) / 2;
      b1 = 1 - c;
      b2 = b0;
    } else if (type === "hp") {
      b0 = (1 + c) / 2;
      b1 = -(1 + c);
      b2 = b0;
    } else {
      b0 = al;
      b1 = 0;
      b2 = -al;
    }
    this.b0 = b0 / a0;
    this.b1 = b1 / a0;
    this.b2 = b2 / a0;
    this.a1 = (-2 * c) / a0;
    this.a2 = (1 - al) / a0;
  }
  run(x) {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1;
    this.x1 = x;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }
}

const rnd = () => Math.random() * 2 - 1;

class EngineProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    const k = (name, defaultValue, maxValue) => ({ name, defaultValue, minValue: 0, maxValue, automationRate: "k-rate" });
    // rpm; load: throttle 0..1; gain: volume; muffle: 0..1 (heard from
    // inside the car, or far off); road: tyre roar (passing cars).
    return [k("rpm", 900, 20000), k("load", 0, 1), k("gain", 0, 4), k("muffle", 0, 1), k("road", 0, 2)];
  }

  constructor() {
    super();
    this.cfg = null;
    this.phase = 0;
    this.k = 0;
    this.jit = 0;
    this.rpm = 900;
    this.load = 0;
    // The firings still sounding: time (samples; below 0: not yet), strength,
    // width, crack, and their fading parts.
    this.pT = new Float32Array(MAX_PULSES);
    this.pA = new Float32Array(MAX_PULSES);
    this.pW = new Float32Array(MAX_PULSES);
    this.pC = new Float32Array(MAX_PULSES);
    this.pTail = new Float32Array(MAX_PULSES);
    this.pCr = new Float32Array(MAX_PULSES);
    this.pEnv = new Float32Array(MAX_PULSES);
    this.pOn = new Uint8Array(MAX_PULSES);
    this.live = 0; // (how many are on)
    this.next = 0;
    this.pipe = new Float32Array(4096);
    this.pipeAt = 0;
    this.pipeLp = 0;
    this.body = new Biquad();
    this.muffler = new Biquad();
    this.muffler2 = new Biquad();
    this.dc = new Biquad();
    this.intake = new Biquad();
    this.mech = new Biquad();
    this.whooshF = new Biquad();
    this.roadF = new Biquad();
    this.roadF2 = new Biquad();
    this.dc.set("hp", 28, 0.7);
    this.mech.set("bp", 5200, 1.2);
    this.roadF.set("lp", 380, 0.7);
    this.roadF2.set("lp", 380, 0.7);
    this.boost = 0;
    this.bov = 0;
    this.whistle = 0;
    this.superPh = 0;
    this.limitT = 0;
    this.t = 0;
    this.port.onmessage = (e) => {
      if (e.data.layout) this._layout(e.data.layout);
    };
  }

  _layout(c) {
    this.cfg = c;
    this.k = 0;
    this.phase = 0;
    this.body.set("bp", c.bodyF, c.bodyQ ?? 2);
    this.intake.set("bp", c.intakeF, 1.4);
    this.pipeD = Math.max(8, Math.min(4000, Math.round((c.pipe * sampleRate) / 1000)));
    this.pipe.fill(0);
    this.norm = c.level / Math.sqrt(c.offsets.length / 4);
  }

  _fire(at, amp, width, crack) {
    let i = this.next;
    for (let n = 0; n < MAX_PULSES && this.pOn[i]; n++) i = (i + 1) % MAX_PULSES;
    this.next = (i + 1) % MAX_PULSES;
    if (!this.pOn[i]) this.live++;
    this.pOn[i] = 1;
    this.pT[i] = -at;
    this.pA[i] = amp;
    this.pW[i] = width;
    this.pC[i] = crack;
    this.pTail[i] = -0.38;
    this.pCr[i] = 1;
    this.pEnv[i] = 1;
  }

  process(inputs, outputs, params) {
    const out = outputs[0];
    const n = out[0].length;
    const c = this.cfg;
    if (!c) {
      for (const ch of out) ch.fill(0);
      return true;
    }
    const sr = sampleRate;
    const rpmTo = params.rpm[0];
    const load = params.load[0];
    const gain = params.gain[0];
    const muffle = params.muffle[0];
    const road = params.road[0];
    const red = c.redline;
    const rpm0 = this.rpm;
    const dRpm = (rpmTo - rpm0) / n;
    // Lifting off sharply with the turbo blowing: the valve lets it out.
    if (c.bov && this.load - load > 0.35 && this.boost > 0.4) this.bov = Math.max(this.bov, this.boost);
    this.load = load;
    const rev = Math.min(rpmTo / red, 1.1);
    // The turbo spools up with throttle above its revs, slower than it lets go.
    const target = c.turbo ? load * Math.min(Math.max((rpmTo - c.spool) / (red * 0.35), 0), 1) : 0;
    const spool = target > this.boost ? n / (0.55 * sr) : n / (0.2 * sr);
    this.boost += (target - this.boost) * Math.min(1, spool);
    // The silencer opens with throttle and revs; muffled from inside or far off.
    const cut = (c.tone + load * c.open + rpmTo * c.revTone) * (1 - 0.6 * muffle);
    this.muffler.set("lp", cut, 0.75);
    this.muffler2.set("lp", cut * 1.4, 0.6);
    const bovF = 900 + 2400 * this.bov;
    this.whooshF.set("bp", bovF, 1.6);
    // Tick-over wobbles; pulled hard it's steady.
    const idle = Math.max(0, 1 - (rpmTo - 700) / 1400) * (1 - load);
    const width0 = (c.width * sr) / 1000;
    const crackFade = Math.exp(-1 / (0.0007 * sr));
    const envFade = Math.exp(-1 / (0.0025 * sr));
    const knockAt = 0.0042 * sr;
    const knockW = 0.0006 * sr;
    const nOff = c.offsets.length;
    const limiter = rpmTo > red * 0.975 && load > 0.6;
    const intakeAmt = c.intake * 0.6 * (0.15 + 0.85 * load) * (0.25 + rev);
    const whistleAmt = c.turbo * 0.045 * this.boost * this.boost;
    const whistleF = c.turboF * (0.35 + 0.65 * this.boost) * (0.6 + 0.4 * rev);
    const superAmt = c.super ? c.super * 0.035 * (0.2 + load) * rev : 0;
    const bovAmt = (c.bov ?? 0) * 0.3 * this.bov;
    const roadAmt = road * 0.5;
    const ch0 = out[0];
    for (let s = 0; s < n; s++) {
      let rpm = rpm0 + dRpm * s;
      rpm *= 1 + 0.015 * idle * Math.sin(TAU * 1.4 * (this.t / sr));
      this.t++;
      // --- Firings ---
      this.phase += rpm / 120 / sr;
      if (limiter) this.limitT = (this.limitT + 1) % Math.round(0.075 * sr);
      while (this.k < nOff && this.phase >= c.offsets[this.k] + this.jit) {
        const k = this.k++;
        this.jit = rnd() * c.rough * 0.04 * (0.4 + idle);
        if (c.offsets[this.k] !== undefined) this.jit = Math.min(this.jit, 0.999 - c.offsets[this.k]);
        // The rev limiter cuts the sparks for a moment, again and again.
        if (limiter && this.limitT < 0.035 * sr) continue;
        let amp = c.strength[k] * (0.16 + 0.84 * load) * (1 + rnd() * c.rough * (0.6 + idle));
        const width = width0 * Math.min(1.5, Math.max(0.45, 1700 / rpm));
        this._fire(0, amp * this.norm, width, c.crack * (0.4 + 0.6 * load));
        // Lifting off at high revs: unburnt fuel goes bang in the exhaust.
        // (pops: about how many a second, near the redline.)
        if (load < 0.08 && rpm > c.popRpm && Math.random() < (c.pops * rev * 120) / (rpm * nOff)) {
          const big = 0.8 + Math.random() * 2.2;
          this._fire(Math.random() * 0.012 * sr, big * this.norm, width * 0.7, 1.4);
        }
      }
      if (this.phase >= 1) {
        this.phase -= 1;
        this.k = 0;
        this.jit = Math.max(this.jit, -c.offsets[0]);
      }
      // --- The firings still sounding ---
      let press = 0;
      let crack = 0;
      let env = 0;
      for (let i = 0, left = this.live; left > 0 && i < MAX_PULSES; i++) {
        if (!this.pOn[i]) continue;
        left--;
        const t = this.pT[i]++;
        if (t < 0) continue;
        const w = this.pW[i];
        const a = this.pA[i];
        if (t < w) press += a * Math.sin((Math.PI * t) / w);
        else {
          press += a * this.pTail[i];
          this.pTail[i] *= 1 - 1 / (1.6 * w);
        }
        const cr = this.pCr[i];
        crack += a * cr * this.pC[i] * rnd();
        if (c.knock) crack += a * c.knock * Math.exp(-Math.abs(t - knockAt) / knockW) * rnd();
        this.pCr[i] = cr * crackFade;
        env += a * this.pEnv[i];
        this.pEnv[i] *= envFade;
        if (t > w * 14 && t > 0.007 * sr) {
          this.pOn[i] = 0;
          this.live--;
        }
      }
      // --- Exhaust: the pipe's echo, the silencer box ---
      const x = press + crack * 0.35;
      let at = this.pipeAt - this.pipeD;
      if (at < 0) at += 4096;
      this.pipeLp += (this.pipe[at] - this.pipeLp) * 0.4;
      const y = x + c.pipeFb * this.pipeLp;
      this.pipe[this.pipeAt] = y;
      this.pipeAt = (this.pipeAt + 1) & 4095;
      let v = y * (1 - c.bodyMix * 0.5) + this.body.run(y) * c.bodyMix * 2;
      v = this.muffler2.run(this.muffler.run(v));
      v = Math.tanh(this.dc.run(v) * c.drive);
      // --- Intake hiss, valve ticks ---
      v += this.intake.run(rnd() * env) * intakeAmt * (1 - 0.5 * muffle);
      v += this.mech.run(rnd()) * c.mech * (0.01 + env * 0.05) * (0.3 + rev) * (1 - 0.7 * muffle);
      // --- Turbo whistle and dump valve, supercharger whine ---
      if (whistleAmt > 0.0005) {
        this.whistle += whistleF / sr;
        if (this.whistle > 1) this.whistle -= 1;
        v += Math.sin(TAU * this.whistle) * whistleAmt * (1 - 0.5 * muffle);
      }
      if (bovAmt > 0.002) v += this.whooshF.run(rnd()) * bovAmt;
      if (superAmt > 0) {
        this.superPh += (rpm * c.superRatio) / sr;
        if (this.superPh > 1) this.superPh -= 1;
        const sp = Math.sin(TAU * this.superPh);
        v += (sp + 0.3 * Math.sin(TAU * 2 * this.superPh)) * superAmt;
      }
      // --- Tyres on the road (passing cars) ---
      if (roadAmt > 0.001) v += this.roadF2.run(this.roadF.run(rnd())) * roadAmt;
      ch0[s] = v * gain;
    }
    this.rpm = rpmTo;
    this.bov *= Math.exp(-n / (0.28 * sr));
    for (let k = 1; k < out.length; k++) out[k].set(ch0);
    return true;
  }
}

registerProcessor("engine", EngineProcessor);
