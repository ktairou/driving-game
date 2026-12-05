// The playable previews' screen controls and the shared glue round the game
// rules (docs/preview-plan.md). Engine-free: each engine's file builds its
// scene, then calls createPlay() and, every frame, play.frame() before
// drawing and play.done() after.
//   Driving: ◀ ▶ to steer, Go and Brake (hold Brake at a stop to reverse).
//   On foot: the stick to walk, drag anywhere else to look.
//   One button for whatever is in front of you: Get out, Open door, Lights
//   on, TV on, Get in. Keys on a PC: arrows/WASD, Space brakes, E acts.
import { createHud } from "./hud.js";
import { createGame, TOUR } from "./play-logic.js";
import { buildPlayWorld } from "./play-world.js";

export const WORLD = buildPlayWorld();

const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};

function createControls(canvas) {
  const root = el("div", "pc-ui");
  const drive = el("div", "pc-drive");
  const left = el("button", "pc-round", "◀");
  const right = el("button", "pc-round", "▶");
  const steerBox = el("div", "pc-steer");
  steerBox.append(left, right);
  const brake = el("button", "pc-pedal pc-brake", "Brake");
  const gas = el("button", "pc-pedal pc-gas", "Go");
  const pedals = el("div", "pc-pedals");
  pedals.append(brake, gas);
  drive.append(steerBox, pedals);
  const walk = el("div", "pc-walk");
  const stick = el("div", "pc-stick");
  const knob = el("div", "pc-knob");
  stick.append(knob);
  walk.append(stick);
  const act = el("button", "pc-action", "");
  act.hidden = true;
  const hint = el("div", "pc-hint", "");
  root.append(drive, walk, act, hint);
  document.body.append(root);

  const held = new Set(); // buttons and keys held down
  const hold = (b, name) => {
    const on = (e) => {
      e.preventDefault();
      b.setPointerCapture?.(e.pointerId);
      held.add(name);
      b.classList.add("on");
    };
    const off = () => {
      held.delete(name);
      b.classList.remove("on");
    };
    b.addEventListener("pointerdown", on);
    for (const ev of ["pointerup", "pointercancel", "lostpointercapture"]) b.addEventListener(ev, off);
  };
  hold(left, "left");
  hold(right, "right");
  hold(gas, "gas");
  hold(brake, "brake");

  // The stick.
  let stickId = null;
  const vec = { x: 0, y: 0 };
  const moveStick = (e) => {
    const r = stick.getBoundingClientRect();
    let dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
    let dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
    const m = Math.hypot(dx, dy);
    if (m > 1) {
      dx /= m;
      dy /= m;
    }
    vec.x = dx;
    vec.y = -dy;
    knob.style.transform = `translate(${dx * 42}px, ${dy * 42}px)`;
  };
  stick.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    stickId = e.pointerId;
    stick.setPointerCapture?.(e.pointerId);
    moveStick(e);
  });
  stick.addEventListener("pointermove", (e) => e.pointerId === stickId && moveStick(e));
  for (const ev of ["pointerup", "pointercancel", "lostpointercapture"])
    stick.addEventListener(ev, (e) => {
      if (e.pointerId !== stickId) return;
      stickId = null;
      vec.x = vec.y = 0;
      knob.style.transform = "";
    });

  // Looking: drag on the picture.
  const looks = new Map(); // pointerId -> last [x, y]
  let lookX = 0;
  let lookY = 0;
  canvas.addEventListener("pointerdown", (e) => {
    looks.set(e.pointerId, [e.clientX, e.clientY]);
    canvas.setPointerCapture?.(e.pointerId);
  });
  canvas.addEventListener("pointermove", (e) => {
    const p = looks.get(e.pointerId);
    if (!p) return;
    lookX += e.clientX - p[0];
    lookY += e.clientY - p[1];
    looks.set(e.pointerId, [e.clientX, e.clientY]);
  });
  for (const ev of ["pointerup", "pointercancel", "lostpointercapture"]) canvas.addEventListener(ev, (e) => looks.delete(e.pointerId));

  // Keys.
  let actionRun = null;
  const KEYS = { ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right", ArrowUp: "gas", KeyW: "gas", ArrowDown: "back", KeyS: "back", Space: "brake" };
  addEventListener("keydown", (e) => {
    if (KEYS[e.code]) held.add("k" + KEYS[e.code]);
    if ((e.code === "KeyE" || e.code === "Enter") && !e.repeat) actionRun?.();
  });
  addEventListener("keyup", (e) => KEYS[e.code] && held.delete("k" + KEYS[e.code]));
  act.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    actionRun?.();
  });

  let mode = null;
  let hintTimer = 0;
  const say = (text) => {
    hint.textContent = text;
    hint.hidden = false;
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => (hint.hidden = true), 7000);
  };
  const seen = new Set();
  return {
    input(dt) {
      const k = (n) => held.has(n) || held.has("k" + n);
      const kb = (held.has("kgas") ? 1 : 0) - (held.has("kback") ? 1 : 0);
      const steer = (k("right") ? 1 : 0) - (k("left") ? 1 : 0);
      const lx = lookX * 0.0055;
      const ly = lookY * 0.0045;
      lookX = lookY = 0;
      void dt;
      return {
        steer,
        throttle: k("gas") ? 1 : 0,
        brake: k("brake") || held.has("kback") ? 1 : 0,
        moveX: vec.x + (mode === "walk" ? steer : 0),
        moveY: vec.y + (mode === "walk" ? kb : 0),
        lookX: lx,
        lookY: ly,
      };
    },
    // Show the right controls and the button for what's in front of you.
    update(game) {
      const m = game.S.mode;
      if (m !== mode) {
        mode = m;
        root.dataset.mode = m;
        drive.hidden = m !== "drive";
        walk.hidden = m !== "walk";
        if (!seen.has(m)) {
          seen.add(m);
          say(m === "drive" ? "Your house is on the left, just past the gap in the pavement. Turn in, stop on the drive, then tap Get out." : "Walk with the stick, drag to look round. Walk up to a door, light switch or the TV and tap the button.");
        }
      }
      const a = game.action();
      actionRun = a ? a.run : null;
      act.hidden = !a;
      if (a && act.textContent !== a.label) act.textContent = a.label;
    },
    show(on) {
      root.hidden = !on;
    },
  };
}

// The TV's picture: a sunny cartoon road with cars going by, drawn on a
// canvas the engines copy onto the screen while the TV is on.
export function createTvPicture() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 144;
  const ctx = canvas.getContext("2d");
  let lastDraw = -1;
  const draw = (t, on) => {
    if (!on) {
      ctx.fillStyle = "#030304";
      ctx.fillRect(0, 0, 256, 144);
      return;
    }
    const g = ctx.createLinearGradient(0, 0, 0, 90);
    g.addColorStop(0, "#3f8fe0");
    g.addColorStop(1, "#bfe3ff");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 90);
    ctx.fillStyle = "#4fae4a";
    ctx.fillRect(0, 90, 256, 20);
    ctx.fillStyle = "#3b3d42";
    ctx.fillRect(0, 108, 256, 36);
    ctx.fillStyle = "#f4f4f0";
    for (let x = -40 + ((t * 120) % 40); x < 256; x += 40) ctx.fillRect(256 - x, 124, 20, 3);
    ctx.fillStyle = "#ffd84a";
    ctx.beginPath();
    ctx.arc(210, 28, 14, 0, Math.PI * 2);
    ctx.fill();
    for (const [i, col] of [[0, "#e23b3b"], [1, "#2f6fd6"], [2, "#f2a93b"]]) {
      const x = ((t * (50 + i * 22) + i * 90) % 330) - 60;
      ctx.fillStyle = col;
      ctx.fillRect(x, 112 + i * 4, 46, 12);
      ctx.fillRect(x + 10, 104 + i * 4, 24, 9);
      ctx.fillStyle = "#111";
      ctx.fillRect(x + 6, 122 + i * 4, 8, 5);
      ctx.fillRect(x + 32, 122 + i * 4, 8, 5);
    }
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.fillRect(8, 8, 78, 20);
    ctx.fillStyle = "#fff";
    ctx.font = "bold 13px sans-serif";
    ctx.fillText("Drive TV", 16, 23);
  };
  return {
    canvas,
    // Redraw (at most 15 times a second); true if the picture changed.
    update(t, on) {
      const key = on ? Math.floor(t * 15) : -2;
      if (key === lastDraw) return false;
      lastDraw = key;
      draw(t, on);
      return true;
    },
  };
}

// The glue: game rules, controls, speed panel and the 40 s tour test.
//   apply(game): copy the game's state onto the engine's scene.
export function createPlay({ id, name, canvas, getStats, apply }) {
  const game = createGame(WORLD);
  const controls = createControls(canvas);
  let touring = false;
  const hud = createHud({
    id,
    name,
    getStats,
    setTraffic() {},
    loop: TOUR,
    label: "40 second tour (drive, walk in, upstairs)",
    trafficButton: false,
    barTop: true,
    restart: () => {
      touring = true;
      controls.show(false);
    },
    onFinish: () => {
      touring = false;
      game.reset();
      controls.show(true);
    },
  });
  let last = 0;
  return {
    game,
    ready() {
      hud.ready();
      controls.update(game);
    },
    // Before drawing: move everything on by one frame.
    frame() {
      hud.begin();
      const now = performance.now();
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      if (touring) game.tour(hud.time());
      else {
        game.step(dt, controls.input(dt));
        controls.update(game);
      }
      apply(game);
    },
    done() {
      hud.end();
    },
    // For the PC test script: the tour at time t, drawn by hand.
    at(t) {
      game.tour(t);
      apply(game);
    },
  };
}
