// The car's own screen while you reverse: the sat nav gives way to the
// picture from the camera on the back, as in a real car. The live picture is
// laid over part of the screen (cabin.js); this draws what's round it, in the
// vehicle's own style (rearcam.js): its words, and the car from above with
// the sensors behind it, lit as you get near something.

const FONT = "-apple-system, 'Segoe UI', Helvetica, Arial, sans-serif";
const MONO = "Menlo, Consolas, 'Courier New', monospace";
const RINGS = [1.6, 1.0, 0.5]; // metres: green, amber, red
const LIT = ["#35c46a", "#ffb31a", "#ff3b30"];

// Where on the screen the picture goes, as parts of its width and height from
// the top left: [x0, y0, x1, y1]. `d`: the sat nav's design; `rear`: the
// camera's.
export function pictureArea(d, rear) {
  if (d.pixels) return [0, 0, 1, 1];
  if (d.style === "round") return [0.1, 0.24, 0.9, 0.72];
  const side = d.w / d.h > 2 ? 0.26 : 0.3; // (the sensors' part)
  return rear.sensorLeft ? [side, 0.13, 0.985, 0.87] : [0.015, 0.13, 1 - side, 0.87];
}

// `info`: { zones (metres, four across the back), text (how far, in words),
// near (metres), flash }.
export function drawRearScreen(c, d, rear, { zones, text, near, flash }) {
  const { w, h } = d;
  const font = rear.font === "mono" || d.pixels ? MONO : FONT;
  c.save();
  c.fillStyle = d.light ? "#e9edf1" : "#0a0d11";
  c.fillRect(0, 0, w, h);
  if (!d.pixels) {
    const ink = d.light ? "#1a2129" : "#f2f5f8";
    const [x0, , x1] = pictureArea(d, rear);
    c.textBaseline = "middle";
    const round = d.style === "round";
    // The words over the picture, and under it.
    c.textAlign = "center";
    c.fillStyle = d.accent;
    c.font = `800 ${Math.round(h * 0.075)}px ${font}`;
    const mid = round ? w / 2 : ((x0 + x1) / 2) * w;
    const wide = (round ? 0.6 : x1 - x0) * w;
    c.fillText(rear.label ?? "REAR CAMERA", mid, h * (round ? 0.17 : 0.068), wide);
    if (!round) {
      c.fillStyle = ink;
      c.font = `600 ${Math.round(h * 0.062)}px ${font}`;
      c.fillText(rear.strip ?? "Check all around you", mid, h * 0.935, wide);
    }
    // How near: in the sensors' part (or under a round screen's picture).
    const stop = near < 0.3;
    c.fillStyle = stop ? (flash ? "#ff3b30" : d.light ? "#e9edf1" : "#0a0d11") : near < RINGS[1] ? "#ff9f1a" : ink;
    c.font = `800 ${Math.round(h * (round ? 0.11 : 0.1))}px ${font}`;
    const side = round ? w / 2 : (rear.sensorLeft ? x0 / 2 : (1 + x1) / 2) * w;
    c.fillText(text, side, h * (round ? 0.83 : 0.87), (round ? 0.5 : 1 - x1 + x0) * w * 0.9);
    if (!round) drawSensors(c, side, h * 0.14, (1 - x1 + x0) * w * 0.86, h * 0.62, zones, d);
  }
  c.restore();
}

// The car from above, and three rings of four behind it.
function drawSensors(c, cx, top, w, h, zones, d) {
  const cw = Math.min(w * 0.46, h * 0.32);
  const ch = h * 0.5;
  c.fillStyle = d.light ? "#8a95a0" : "#aab4be";
  c.beginPath();
  c.roundRect(cx - cw / 2, top, cw, ch, cw * 0.28);
  c.fill();
  c.fillStyle = d.light ? "#3b4650" : "#1b232b";
  for (const [y, t] of [[0.24, 0.14], [0.74, 0.12]]) {
    c.beginPath();
    c.roundRect(cx - cw * 0.36, top + ch * y, cw * 0.72, ch * t, 3);
    c.fill();
  }
  const r0 = cw * 0.62;
  const step = Math.min((h - ch) / 3.4, (w / 2 - r0) / 2.6);
  c.lineWidth = Math.max(3, step * 0.66);
  for (let i = 0; i < 4; i++) {
    // (Left to right across the bumper, as you look at the picture.)
    const a1 = (150 - i * 30 - 2) * (Math.PI / 180);
    const a0 = a1 - 26 * (Math.PI / 180);
    for (let k = 0; k < 3; k++) {
      c.strokeStyle = zones[i] < RINGS[k] ? LIT[k] : d.light ? "#c6ced6" : "#26303a";
      c.beginPath();
      c.arc(cx, top + ch * 0.82, r0 + (2 - k) * step, a0, a1);
      c.stroke();
    }
  }
}
