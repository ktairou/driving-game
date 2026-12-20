import { report } from "./report.js";
import { startFailed, drawingLost } from "./memory.js";

// Makes sure the game can be seen. On an iPad it has opened to a black screen
// with everything running behind it, and nothing said why. So for a while after
// the start (and after coming back to the app, or a change of graphics level)
// this looks at a few dots of the finished picture. If nearly all are black twice
// running, it writes down what it can find out (Settings > Problem report) and
// tries to put it right, one thing at a time, gentlest first.

const LOOKS = 20; // how many times to look, a second apart
const DARK = 24; // of 255: a dot no brighter than this counts as black (the darkest night has few under 45)
const BRIGHT = 5; // it takes this many brighter dots for the picture to be there (a lamp or two may still shine)
const AGAIN = "drivingGame.black"; // when the game last started again because of this
const COLS = [0.1, 0.3, 0.5, 0.7, 0.9];
const ROWS = [0.08, 0.25, 0.5, 0.75, 0.94];

export class PictureCheck {
  // mendSkies(): loads afresh any sky that has gone wrong (a promise: true if one had).
  // rebuild(): makes the finishing effects afresh. resetCamera(): puts the camera back behind the car.
  constructor({ engine, scene, camera, mendSkies, rebuild, resetCamera }) {
    this.engine = engine;
    this.scene = scene;
    this.camera = camera;
    this.fixes = [
      ["a fresh sky", mendSkies],
      ["new finishing effects", rebuild],
      ["a fresh camera", resetCamera],
      ["no finishing effects", () => this._plain()],
      ["starting again", () => this._startAgain()],
    ];
    this.dot = new Uint8Array(4);
    this.said = false;
    this.busy = false; // (a repair is still going on)
    this.watch();
    document.addEventListener("visibilitychange", () => document.hidden || this.watch());
  }

  // Look for a while from now.
  watch() {
    this.left = LOOKS;
    this.due = performance.now() + 500;
    this.black = 0;
    this.tried = 0;
  }

  // How bright the dots are (0 to 255): the BRIGHTth brightest. Only right after a frame is drawn.
  brightest() {
    const { engine, dot } = this;
    const gl = engine._gl;
    engine.restoreDefaultFramebuffer();
    const w = gl.drawingBufferWidth;
    const h = gl.drawingBufferHeight;
    const all = [];
    for (const y of ROWS) {
      for (const x of COLS) {
        gl.readPixels(Math.floor(w * x), Math.floor(h * y), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, dot);
        all.push(Math.max(dot[0], dot[1], dot[2]));
      }
    }
    return all.sort((a, b) => b - a)[BRIGHT - 1];
  }

  // Every frame, straight after it's drawn.
  afterFrame() {
    const now = performance.now();
    if (this.left <= 0 || this.busy || document.hidden || now < this.due) return;
    this.due = now + 1000;
    this.left--;
    // (Taken away by the graphics chip: nothing here can mend that. The game starts again: memory.js.)
    if (this.engine._gl.isContextLost()) return drawingLost();
    const light = this.brightest();
    if (light > DARK) {
      if (this.tried) report.add("info", `The picture came back after: ${this.fixes[this.tried - 1][0]}`);
      else if (!this.said) report.add("info", `The picture is there · ${this._size()}`);
      this.said = true;
      this.black = this.tried = 0;
      return;
    }
    if (++this.black < 2) return;
    if (!this.tried) report.add("error", `Black picture (${light}) · ${this._facts()}`);
    const fix = this.fixes[this.tried];
    if (!fix) return;
    this.tried++;
    this.left = Math.max(this.left, 3);
    this.due = now + 1500;
    this._try(fix);
  }

  async _try([name, mend]) {
    this.busy = true;
    try {
      // (Nothing for it to mend: on to the next.)
      if ((await mend()) === false) this.due = 0;
      else this.due = performance.now() + 1500;
    } catch (err) {
      report.add("error", `Couldn't try ${name}: ${err?.message ?? err}`);
    }
    this.busy = false;
  }

  _size() {
    const c = this.engine.getRenderingCanvas();
    return `drawn at ${c.width}x${c.height}, shown at ${c.clientWidth}x${c.clientHeight}`;
  }

  // What might be behind it, for the report.
  _facts() {
    const { engine, scene, camera } = this;
    const gl = engine._gl;
    const faults = [];
    for (let e = gl.getError(); e && faults.length < 5; e = gl.getError()) faults.push(e);
    // The same view without the finishing effects: which half is at fault?
    const was = scene.postProcessesEnabled;
    scene.postProcessesEnabled = false;
    scene.render();
    const bare = this.brightest();
    scene.postProcessesEnabled = was;
    const effects = (camera._postProcesses ?? []).filter(Boolean).map((p) => `${p.name} ${p.width}x${p.height}${p.isReady() ? "" : " NOT READY"}`);
    const at = camera.position.asArray();
    return [
      `without effects ${bare > DARK ? "it's there" : "black too"}`,
      this._size(),
      `chip faults ${faults.join(",") || "none"}`,
      `lost ${gl.isContextLost() ? "YES" : "no"}`,
      `camera ${at.every(Number.isFinite) ? at.map(Math.round).join(",") : "NOT A NUMBER"}`,
      `exposure ${scene.imageProcessingConfiguration.exposure}`,
      effects.join(", "),
    ].join(" · ");
  }

  // Draw straight to the screen: plainer, but there.
  _plain() {
    this.scene.postProcessesEnabled = false;
    this.scene.imageProcessingConfiguration.applyByPostProcess = false;
  }

  // Last of all, start the game again with lighter graphics (but not over and over).
  _startAgain() {
    const last = +(sessionStorage.getItem(AGAIN) ?? 0);
    if (Date.now() - last < 600000) return;
    sessionStorage.setItem(AGAIN, String(Date.now()));
    startFailed();
    location.reload();
  }
}
