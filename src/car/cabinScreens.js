// Two small pictures for the cockpit (cabin.js): the heater controls under
// the sat nav, and the dashcam's screen on the windscreen.

const FONT = "-apple-system, 'Segoe UI', Helvetica, Arial, sans-serif";
const SERIF = "Georgia, 'Times New Roman', serif";

function roundRect(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

// The hazard warning triangle (red, outlined), centred on (x, y).
function hazard(c, x, y, s, lit) {
  c.beginPath();
  c.moveTo(x, y - s);
  c.lineTo(x + s * 1.05, y + s * 0.75);
  c.lineTo(x - s * 1.05, y + s * 0.75);
  c.closePath();
  c.lineWidth = Math.max(2, s * 0.28);
  c.strokeStyle = lit ? "#ff3b2f" : "#c42a20";
  c.stroke();
}

// Little button symbols, about 2s across, in `colour`.
function glyph(c, kind, x, y, s, colour) {
  c.strokeStyle = colour;
  c.fillStyle = colour;
  c.lineWidth = Math.max(1.5, s * 0.16);
  c.lineCap = "round";
  if (kind === "fan") {
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3;
      c.beginPath();
      c.ellipse(x + Math.cos(a) * s * 0.45, y + Math.sin(a) * s * 0.45, s * 0.45, s * 0.2, a, 0, Math.PI * 2);
      c.fill();
    }
  } else if (kind === "ac") {
    c.font = `700 ${Math.round(s * 1.05)}px ${FONT}`;
    c.textAlign = "center";
    c.fillText("A/C", x, y + s * 0.38);
  } else if (kind === "rear") {
    c.strokeRect(x - s * 0.8, y - s * 0.55, s * 1.6, s * 1.1);
    for (const dx of [-0.4, 0, 0.4]) {
      c.beginPath();
      c.moveTo(x + dx * s, y - s * 0.35);
      c.quadraticCurveTo(x + dx * s + s * 0.15, y, x + dx * s, y + s * 0.35);
      c.stroke();
    }
  } else if (kind === "front") {
    c.beginPath();
    c.moveTo(x - s * 0.9, y + s * 0.5);
    c.quadraticCurveTo(x, y - s * 0.9, x + s * 0.9, y + s * 0.5);
    c.closePath();
    c.stroke();
    for (const dx of [-0.35, 0, 0.35]) {
      c.beginPath();
      c.moveTo(x + dx * s, y - s * 0.1);
      c.lineTo(x + dx * s, y + s * 0.35);
      c.stroke();
    }
  } else if (kind === "recirc") {
    c.beginPath();
    c.arc(x, y + s * 0.1, s * 0.6, Math.PI * 1.05, Math.PI * 2.1);
    c.stroke();
    c.beginPath();
    c.moveTo(x + s * 0.62, y + s * 0.3);
    c.lineTo(x + s * 0.3, y + s * 0.05);
    c.lineTo(x + s * 0.85, y - s * 0.05);
    c.fill();
    c.beginPath();
    c.moveTo(x - s * 0.9, y + s * 0.55);
    c.lineTo(x + s * 0.9, y + s * 0.55);
    c.stroke();
  } else if (kind === "seat") {
    c.beginPath();
    c.moveTo(x - s * 0.3, y - s * 0.8);
    c.lineTo(x - s * 0.5, y + s * 0.3);
    c.lineTo(x + s * 0.6, y + s * 0.3);
    c.stroke();
    for (const dx of [0.0, 0.3, 0.6]) {
      c.beginPath();
      c.moveTo(x + dx * s - s * 0.1, y - s * 0.1);
      c.quadraticCurveTo(x + dx * s + s * 0.1, y - s * 0.4, x + dx * s - s * 0.05, y - s * 0.7);
      c.stroke();
    }
  } else if (kind === "auto") {
    c.font = `700 ${Math.round(s * 0.95)}px ${FONT}`;
    c.textAlign = "center";
    c.fillText("AUTO", x, y + s * 0.34);
  }
  c.lineCap = "butt";
}

// The temperature scale round a knob: blue to red.
function tempArc(c, x, y, r) {
  const g = c.createLinearGradient(x - r, 0, x + r, 0);
  g.addColorStop(0, "#2f7bff");
  g.addColorStop(1, "#ff3b2f");
  c.beginPath();
  c.arc(x, y, r, Math.PI * 0.8, Math.PI * 2.2);
  c.lineWidth = 5;
  c.strokeStyle = g;
  c.stroke();
}

// The heater controls, 384 x 96, for a style (cabinStyle.js). The knobs are
// real (cabin.js puts them 48 px in from each end); this is what's round
// and between them. `lit`: the buttons' symbols glow (headlights on).
export function drawControls(c, style, { lit }) {
  const W = 384;
  const H = 96;
  const kind = style.controls;
  const on = lit ? "#ffb54a" : "#9aa6b2";
  c.clearRect(0, 0, W, H);
  if (kind === "touch") {
    // One glass panel: temperatures with little arrows, thin symbols.
    const g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#15181c");
    g.addColorStop(1, "#050607");
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
    c.fillStyle = "rgba(255,255,255,0.06)";
    c.fillRect(0, 0, W, H * 0.42);
    c.fillStyle = "#eef3f8";
    c.textAlign = "center";
    c.font = `300 30px ${FONT}`;
    c.fillText("20.5°", 56, 60);
    c.fillText("20.5°", W - 56, 60);
    c.font = `400 12px ${FONT}`;
    c.fillStyle = "#7f8a96";
    c.fillText("‹      ›", 56, 82);
    c.fillText("‹      ›", W - 56, 82);
    const ink = lit ? "#cfe8ff" : "#c8d0d8";
    ["fan", "front", "rear", "seat"].forEach((k, i) => glyph(c, k, 126 + i * 44, 48, 11, ink));
    hazard(c, 192, 84, 6, lit);
    return;
  }
  // Panel background: brushed metal for a classic, dark plastic otherwise.
  if (kind === "classic") {
    const g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#2a1a10");
    g.addColorStop(1, "#160d07");
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
  } else {
    c.fillStyle = kind === "chunky" ? "#121416" : "#0b0d10";
    c.fillRect(0, 0, W, H);
  }
  // Round the knobs: a temperature scale (or, in an old car, words).
  for (const [x, label] of [[48, "TEMP"], [W - 48, kind === "classic" ? "FAN" : "TEMP"]]) {
    if (kind === "classic") {
      c.fillStyle = "#e9dfc4";
      c.font = `600 11px ${SERIF}`;
      c.textAlign = "center";
      c.fillText(label === "TEMP" ? "COLD   HOT" : "0  1  2  3", x, 90);
    } else tempArc(c, x, 48, kind === "chunky" ? 42 : 38);
  }
  c.textAlign = "center";
  if (kind === "toggles") {
    // A sports car's row of flick switches, the hazard one red.
    const labels = ["ESC", "MODE", "", "A/C", "AUX"];
    labels.forEach((t, i) => {
      const x = 120 + i * 36;
      if (i === 2) {
        roundRect(c, x - 13, 22, 26, 40, 5);
        c.fillStyle = "#3a0c0a";
        c.fill();
        hazard(c, x, 44, 8, lit);
        return;
      }
      roundRect(c, x - 9, 20, 18, 44, 4);
      c.fillStyle = "#1b1f24";
      c.fill();
      const g = c.createLinearGradient(x - 5, 0, x + 5, 0);
      g.addColorStop(0, "#5b6068");
      g.addColorStop(0.5, "#d4d8dd");
      g.addColorStop(1, "#5b6068");
      c.fillStyle = g;
      c.fillRect(x - 5, 26, 10, 22);
      c.fillStyle = lit ? style.accentHex : "#8c96a0";
      c.font = `700 10px ${FONT}`;
      c.fillText(t, x, 80);
    });
    return;
  }
  if (kind === "classic") {
    // Three chrome toggle switches and a red hazard tab.
    [140, 180, 244].forEach((x, i) => {
      c.beginPath();
      c.arc(x, 44, 11, 0, Math.PI * 2);
      c.fillStyle = "#b9bdc2";
      c.fill();
      c.fillStyle = "#e9eef2";
      c.fillRect(x - 3, 20, 6, 24);
      c.fillStyle = "#e9dfc4";
      c.font = `600 10px ${SERIF}`;
      c.fillText(["LIGHTS", "WIPE", "HEAT"][i], x, 80);
    });
    roundRect(c, 200, 70, 24, 18, 3);
    c.fillStyle = "#8a1a12";
    c.fill();
    hazard(c, 212, 80, 5, lit);
    return;
  }
  // Buttons: plastic keys with symbols, the hazard in the middle; a small
  // temperature read-out above each knob's scale.
  const big = kind === "chunky";
  const keys = big ? ["fan", "rear", "recirc"] : ["ac", "front", "rear", "recirc"];
  const n = keys.length + 1;
  const kw = big ? 50 : 40;
  const gap = big ? 6 : 5;
  const x0 = W / 2 - (n * kw + (n - 1) * gap) / 2;
  const order = [...keys.slice(0, Math.floor(keys.length / 2)), "hazard", ...keys.slice(Math.floor(keys.length / 2))];
  order.forEach((k, i) => {
    const x = x0 + i * (kw + gap);
    roundRect(c, x, big ? 18 : 24, kw, big ? 58 : 48, big ? 10 : 6);
    c.fillStyle = k === "hazard" ? "#22090a" : big ? "#24282d" : "#171a1e";
    c.fill();
    c.lineWidth = 1.5;
    c.strokeStyle = big ? "#3a3f45" : "#2a2f35";
    c.stroke();
    const cx = x + kw / 2;
    const cy = big ? 47 : 48;
    if (k === "hazard") hazard(c, cx, cy + 2, big ? 12 : 10, lit);
    else glyph(c, k, cx, cy, big ? 12 : 10, on);
    // (A little light on the A/C and air buttons, on.)
    if (k === "ac" || k === "recirc") {
      c.fillStyle = "#3ddc84";
      c.fillRect(cx - 6, (big ? 18 : 24) + 5, 12, 3);
    }
  });
  if (!big) {
    c.fillStyle = lit ? "#ffd08a" : "#dfe6ee";
    c.font = `600 15px ${FONT}`;
    c.fillText("21.0", 48, 22);
    c.fillText("21.0", W - 48, 22);
  }
}

// The dashcam's screen, 192 x 112, for one of three dashcams:
//   wedge: a little picture of the road ahead (sky, road, lines going by)
//          with REC and the time on it
//   round: a round screen, a ring that fills as it records, the speed
//   box:   plain writing, as on a cheap one
// `info`: { clock, night (0-1), speed, unit, recording (s), travelled (m),
// steer (-1..1), accent, flash }.
export function drawDashcam(c, shape, info) {
  const W = 192;
  const H = 112;
  const t = Math.floor(info.recording);
  const rec = `${String(Math.floor(t / 3600)).padStart(2, "0")}:${String(Math.floor(t / 60) % 60).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
  c.fillStyle = "#000";
  c.fillRect(0, 0, W, H);
  if (shape === "wedge") {
    // The road ahead, drawn simply: day or night.
    const n = info.night;
    const mix = (a, b) => a.map((v, i) => Math.round(v + (b[i] - v) * n));
    const sky = mix([140, 180, 220], [8, 14, 28]);
    const ground = mix([70, 92, 52], [10, 14, 10]);
    const hy = 50;
    c.fillStyle = `rgb(${sky})`;
    c.fillRect(0, 0, W, hy);
    c.fillStyle = `rgb(${ground})`;
    c.fillRect(0, hy, W, H - hy);
    const vx = W / 2 - info.steer * 26;
    c.fillStyle = n > 0.5 ? "#26282c" : "#55585e";
    c.beginPath();
    c.moveTo(vx - 4, hy);
    c.lineTo(vx + 4, hy);
    c.lineTo(W * 0.95, H);
    c.lineTo(W * 0.05, H);
    c.closePath();
    c.fill();
    // Centre dashes coming toward you as you drive.
    c.fillStyle = n > 0.5 ? "#c8c8a0" : "#f0f0f0";
    const phase = (info.travelled / 6) % 1;
    for (let k = 0; k < 6; k++) {
      const f0 = (k + phase) / 6;
      const f1 = f0 + 0.05;
      if (f1 > 1) continue;
      const e0 = f0 * f0;
      const e1 = f1 * f1;
      const y0 = hy + (H - hy) * e0;
      const y1 = hy + (H - hy) * e1;
      const x0 = vx + (W / 2 - vx) * e0;
      const x1 = vx + (W / 2 - vx) * e1;
      c.beginPath();
      c.moveTo(x0 - 0.5 - e0 * 2, y0);
      c.lineTo(x0 + 0.5 + e0 * 2, y0);
      c.lineTo(x1 + 0.5 + e1 * 2, y1);
      c.lineTo(x1 - 0.5 - e1 * 2, y1);
      c.fill();
    }
    // Headlight glow at night.
    if (n > 0.5) {
      const g = c.createRadialGradient(W / 2, H, 4, W / 2, H, 70);
      g.addColorStop(0, "rgba(255,240,200,0.35)");
      g.addColorStop(1, "rgba(255,240,200,0)");
      c.fillStyle = g;
      c.fillRect(0, hy, W, H - hy);
    }
    c.fillStyle = "rgba(0,0,0,0.45)";
    c.fillRect(0, 0, W, 18);
    c.fillRect(0, H - 18, W, 18);
    if (info.flash) {
      c.beginPath();
      c.arc(10, 9, 4.5, 0, Math.PI * 2);
      c.fillStyle = "#ff2a2a";
      c.fill();
    }
    c.fillStyle = "#ffffff";
    c.font = `700 11px ${FONT}`;
    c.textAlign = "left";
    c.fillText("REC", 18, 13);
    c.textAlign = "right";
    c.fillText(info.clock, W - 6, 13);
    c.textAlign = "left";
    c.font = `600 11px ${FONT}`;
    c.fillText(`${info.speed} ${info.unit}`, 6, H - 5);
    c.textAlign = "right";
    c.fillText("GPS ●", W - 6, H - 5);
    return;
  }
  if (shape === "round") {
    // A round screen in a square picture: a ring fills once a minute.
    const cx = W / 2;
    const cy = H / 2;
    const r = 50;
    // (The screen is square but the picture is wider: drawn squeezed, so it
    // comes out round.)
    const sx = W / H;
    c.save();
    c.translate(cx, cy);
    c.scale(1 / sx, 1);
    c.beginPath();
    c.arc(0, 0, r, 0, Math.PI * 2);
    c.fillStyle = "#06080c";
    c.fill();
    c.beginPath();
    c.arc(0, 0, r - 5, 0, Math.PI * 2);
    c.lineWidth = 6;
    c.strokeStyle = "#1a1f26";
    c.stroke();
    c.beginPath();
    c.arc(0, 0, r - 5, -Math.PI / 2, -Math.PI / 2 + ((info.recording % 60) / 60) * Math.PI * 2);
    c.strokeStyle = info.accent;
    c.stroke();
    c.textAlign = "center";
    c.fillStyle = "#ffffff";
    c.font = `700 30px ${FONT}`;
    c.fillText(String(info.speed), 0, 8);
    c.fillStyle = "#8a96a3";
    c.font = `600 10px ${FONT}`;
    c.fillText(info.unit, 0, 22);
    c.fillStyle = info.flash ? "#ff2a2a" : "#5a1010";
    c.beginPath();
    c.arc(-10, -24, 4, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "#d0d6dc";
    c.font = `700 9px ${FONT}`;
    c.textAlign = "left";
    c.fillText("REC", -4, -21);
    c.restore();
    return;
  }
  // A plain one: lines of writing, green on black.
  c.fillStyle = "#020702";
  c.fillRect(0, 0, W, H);
  c.strokeStyle = "rgba(60,255,120,0.08)";
  c.lineWidth = 1;
  for (let y = 0; y < H; y += 4) {
    c.beginPath();
    c.moveTo(0, y + 0.5);
    c.lineTo(W, y + 0.5);
    c.stroke();
  }
  c.textAlign = "left";
  c.font = `700 15px ui-monospace, Menlo, Consolas, monospace`;
  c.fillStyle = info.flash ? "#ff3a3a" : "#7a1a1a";
  c.fillText("●", 8, 22);
  c.fillStyle = "#5dff8c";
  c.fillText(`REC ${rec}`, 26, 22);
  c.fillText(info.clock, 8, 48);
  c.fillText(`${String(info.speed).padStart(3, " ")} ${info.unit}`, 8, 74);
  c.font = `600 11px ui-monospace, Menlo, Consolas, monospace`;
  c.fillStyle = "#3fbf66";
  c.fillText("G-SENSOR ON  ·  LOOP 3 MIN", 8, 100);
}
