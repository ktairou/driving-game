import { TransformNode } from "@babylonjs/core";
import { Solids } from "./solids.js";
import { plainMaterial, rgb } from "./materials.js";

// The airliners, built in code: one shape, in each country's colours. Parked
// ones and flying ones are all copies (instances) of the same few meshes.
// In a plane's own space z is forwards, x to its right, and its wheels stand
// at y = 0. It is 33 m long and 32 m across.

export const PLANE = { length: 33, span: 32, y: 4.1, r: 2.05 };
// What a passenger by a window behind the wing sees from: their eyes, and the
// windows along the side (in the cabin below, and drawn on the outside).
export const SEAT = { x: 0.98, y: 4.84, z: -7.3 };
const WINDOW_Y = 4.72;

const COLOURS = {
  britain: [[0.04, 0.1, 0.34], [0.72, 0.04, 0.07]],
  france: [[0.05, 0.16, 0.5], [0.75, 0.06, 0.09]],
  egypt: [[0.04, 0.3, 0.36], [0.86, 0.6, 0.14]],
  usa: [[0.1, 0.24, 0.55], [0.8, 0.82, 0.86]],
};

export class Planes {
  constructor(scene) {
    this.scene = scene;
    const s = new Solids();
    const { y: Y, r: R } = PLANE;
    // The body, nose to tail: [z, radius, how far its middle is lifted].
    const body = [[16.5, 0.02, -0.45], [16.2, 0.45, -0.42], [15.6, 0.92, -0.34], [14.6, 1.42, -0.2], [13.2, 1.8, -0.08], [11.4, 2.02, 0], [9, R, 0], [-6, R, 0], [-9, 1.86, 0.18], [-12, 1.36, 0.62], [-14.6, 0.78, 1.08], [-16.2, 0.36, 1.36], [-16.6, 0.02, 1.4]];
    const sides = 18;
    const spot = (i, j, out = 0) => {
      const a = (j / sides) * Math.PI * 2;
      const [z, r, up] = body[i];
      return [Math.cos(a) * (r + out), Y + up + Math.sin(a) * (r + out), z];
    };
    for (let i = 0; i + 1 < body.length; i++) {
      for (let j = 0; j < sides; j++) {
        // (Grey underneath.)
        const under = Math.sin(((j + 0.5) / sides) * Math.PI * 2) < -0.62;
        const a = [((j + 0.5) / sides) * Math.PI * 2];
        const n = (k, m) => {
          const t = (m / sides) * Math.PI * 2;
          const p = body[Math.max(0, k - 1)];
          const q = body[Math.min(body.length - 1, k + 1)];
          const slope = (q[1] - p[1]) / (p[0] - q[0]);
          const l = Math.hypot(1, slope);
          return [Math.cos(t) / l, Math.sin(t) / l, slope / l];
        };
        const g = s.part(under ? "belly" : "white");
        g.addQuad(spot(i, j), spot(i, j + 1), spot(i + 1, j + 1), spot(i + 1, j), [Math.cos(a[0]), Math.sin(a[0]), 0.01], [0, 0], [1, 0], [1, 1], [0, 1], [n(i, j), n(i, j + 1), n(i + 1, j + 1), n(i + 1, j)]);
      }
    }
    // Cabin windows down both sides, the doors, and the cockpit's windows.
    const onSide = (z, y, out) => {
      const up = y - Y;
      return [Math.sqrt(Math.max(0, (R + out) ** 2 - up * up)), y, z];
    };
    for (const d of [-1, 1]) {
      const m = (p) => [p[0] * d, p[1], p[2]];
      for (let z = -8.2; z <= 10.6; z += 1.05) {
        if (Math.abs(z - 1) < 0.5) continue;
        const [w, h] = [0.2, 0.28];
        s.quad("glass", m(onSide(z - w, WINDOW_Y - h, 0.02)), m(onSide(z + w, WINDOW_Y - h, 0.02)), m(onSide(z + w, WINDOW_Y + h, 0.02)), m(onSide(z - w, WINDOW_Y + h, 0.02)), [d * 0.95, 0.3, 0]);
      }
      for (const z of [11.5, -9.3]) {
        const k = z < 0 ? 0.9 : 0.985;
        const p = (dz, y) => {
          const q = onSide(z + dz, y, 0.02);
          return [q[0] * k * d, q[1] + (z < 0 ? 0.15 : 0), q[2]];
        };
        s.quad("grey", p(-0.5, 3.6), p(0.5, 3.6), p(0.5, 5.4), p(-0.5, 5.4), [d, 0.1, 0]);
      }
    }
    for (const [a0, a1] of [[0.09, 0.165], [0.17, 0.245], [0.255, 0.33], [0.335, 0.41]]) {
      const at = (t, z, r, up) => [Math.cos(t * Math.PI * 2) * r, Y + up + Math.sin(t * Math.PI * 2) * r, z];
      s.quad("glass", at(a0, 14.75, 1.39, -0.2), at(a1, 14.75, 1.39, -0.2), at(a1, 13.75, 1.71, -0.1), at(a0, 13.75, 1.71, -0.1), [Math.cos(((a0 + a1) / 2) * 6.283), Math.sin(((a0 + a1) / 2) * 6.283), 0.4]);
    }
    // Wings, tail and fins: [front z, back z, thickness] at the root and tip.
    const wing = (name, root, tip, up = [0, 1, 0]) => {
      // Each of root, tip: { p: [x, y], z0, z1, t }. Thickest a third of the way back.
      const sec = ({ p, z0, z1, t }) => {
        const m = z0 + (z1 - z0) * 0.32;
        const o = (k, z) => [p[0] + up[0] * k, p[1] + up[1] * k, z];
        return [o(0, z0), o(t / 2, m), o(0.02, z1), o(-t / 2, m)];
      };
      const [a, b] = [sec(root), sec(tip)];
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        const top = i < 2 ? 1 : -1;
        s.quad(name, a[i], a[j], b[j], b[i], [up[0] * top, up[1] * top, i === 0 || i === 3 ? 0.25 : -0.08]);
      }
      s.quad(name, b[0], b[1], b[2], b[3], [Math.sign(tip.p[0] - root.p[0]) || 0, tip.p[1] > root.p[1] + 1 ? 1 : 0, 0.01]);
    };
    for (const d of [-1, 1]) {
      wing("white", { p: [d * 1.2, 3.1], z0: 4.6, z1: -3.4, t: 1 }, { p: [d * 5.6, 3.4], z0: 1.9, z1: -3.2, t: 0.62 });
      wing("white", { p: [d * 5.6, 3.4], z0: 1.9, z1: -3.2, t: 0.62 }, { p: [d * 15.4, 4.25], z0: -4, z1: -6, t: 0.22 });
      wing("colour", { p: [d * 15.4, 4.25], z0: -4, z1: -6, t: 0.18 }, { p: [d * 16, 6.1], z0: -5.7, z1: -6.7, t: 0.08 }, [1, 0.1, 0]);
      s.quad("grey", [d * 2.2, 3.5, -3], [d * 12, 4.08, -4.95], [d * 12, 4.1, -4.75], [d * 2.2, 3.56, -2.75], [0, 1, 0]);
      wing("white", { p: [d * 0.6, 5.2], z0: -12.2, z1: -15.6, t: 0.4 }, { p: [d * 5.9, 5.75], z0: -14.6, z1: -16.4, t: 0.14 });
      // Engines, hung under the wings.
      s.lathe("colour", d * 5.5, 2.15, 0, [[4.5, 0.92], [4.35, 1.08], [2.6, 1.16], [0.6, 1]], { axis: "z", sides: 16 });
      s.lathe("metal", d * 5.5, 2.15, 0, [[4.36, 0.88], [4.52, 0.93], [4.55, 1.02], [4.36, 1.09]], { axis: "z", sides: 16 });
      s.lathe("metal", d * 5.5, 2.15, 0, [[0.6, 0.86], [-0.9, 0.5], [-1.5, 0.1]], { axis: "z", sides: 12 });
      s.lathe("dark", d * 5.5, 2.15, 0, [[3.7, 0.9], [3.71, 0.02]], { axis: "z", sides: 16 });
      s.lathe("white", d * 5.5, 2.15, 0, [[3.72, 0.3], [4.1, 0.02]], { axis: "z", sides: 8 });
      s.box("white", d * 5.5 - 0.14, d * 5.5 + 0.14, 2.9, 3.4, -1.2, 3.2, "");
    }
    wing("colour", { p: [0, 5.3], z0: -10.6, z1: -15.6, t: 0.5 }, { p: [0, 11.2], z0: -15, z1: -17.2, t: 0.2 }, [1, 0, 0]);
    wing("stripe", { p: [0, 8.1], z0: -12.9, z1: -16.48, t: 0.4 }, { p: [0, 9.2], z0: -13.62, z1: -16.72, t: 0.34 }, [1, 0, 0]);
    // A band of colour along each side, under the windows.
    for (const d of [-1, 1]) {
      for (const [name, y0, y1] of [["colour", 3.72, 4.02], ["stripe", 3.55, 3.68]]) {
        const [a, b] = [onSide(0, y0, 0.015), onSide(0, y1, 0.015)];
        s.quad(name, [a[0] * d, y0, -6.5], [a[0] * d, y0, 10.2], [b[0] * d, y1, 10.2], [b[0] * d, y1, -6.5], [d, -0.1, 0]);
      }
    }
    // Wheels: a pair under the nose and a set under each wing.
    const gear = new Solids();
    const wheel = (x, y, z, r, w) => {
      gear.lathe("dark", x - w / 2, y, z, [[0, 0.02], [0, r], [w, r], [w, 0.02]], { axis: "x", sides: 12, smooth: false });
    };
    gear.bar("metal", [0, 0.6, 11.2], [0, 2.9, 11], 0.1);
    for (const d of [-1, 1]) {
      wheel(d * 0.3, 0.42, 11.2, 0.42, 0.24);
      gear.bar("metal", [d * 2.6, 0.7, -1.6], [d * 2.6, 3.3, -1.4], 0.16);
      for (const z of [-1, -2.2]) for (const o of [-0.34, 0.34]) wheel(d * 2.6 + o, 0.56, z, 0.56, 0.3);
    }

    const paint = (name, c, o) => plainMaterial(scene, `plane_${name}`, rgb(...c), o);
    const shared = {
      white: paint("white", [0.9, 0.91, 0.93], { metallic: 0.1, roughness: 0.28 }),
      belly: paint("belly", [0.55, 0.58, 0.62], { metallic: 0.2, roughness: 0.35 }),
      grey: paint("grey", [0.62, 0.65, 0.69], { metallic: 0.2, roughness: 0.4 }),
      glass: paint("glass", [0.03, 0.045, 0.06], { metallic: 0.5, roughness: 0.12 }),
      metal: paint("metal", [0.68, 0.69, 0.71], { metallic: 0.9, roughness: 0.28 }),
      dark: paint("dark", [0.03, 0.03, 0.035], { roughness: 0.8 }),
    };
    this.parts = s.meshes("plane", scene, shared);
    this.gearParts = gear.meshes("planeGear", scene, shared);
    this.liveries = {};
    for (const [id, [colour, stripe]] of Object.entries(COLOURS)) {
      const c = this.parts.colour.clone(`plane_colour_${id}`);
      c.material = paint(`colour_${id}`, colour, { metallic: 0.15, roughness: 0.3 });
      const t = this.parts.stripe.clone(`plane_stripe_${id}`);
      t.material = paint(`stripe_${id}`, stripe, { metallic: 0.15, roughness: 0.3 });
      this.liveries[id] = [c, t];
    }
    this.parts.colour.dispose();
    this.parts.stripe.dispose();
    delete this.parts.colour;
    delete this.parts.stripe;
    this.masters = [...Object.values(this.parts), ...Object.values(this.gearParts), ...Object.values(this.liveries).flat()];
    // (Never drawn themselves, only their copies.)
    for (const m of this.masters) {
      m.isVisible = false;
      m.alwaysSelectAsActiveMesh = true; // (so the copies' shadows are drawn: main.js)
    }
    this.casters = [this.parts.white, this.parts.belly, ...Object.values(this.liveries).map((l) => l[0])];
    this.count = 0;
  }

  // A plane in a country's colours: { root, gear } to move about, or to leave
  // where it is (`still`: its place is worked out once).
  make(livery, { x = 0, y = 0, z = 0, heading = 0, still = false } = {}) {
    const id = this.count++;
    const root = new TransformNode(`planeRoot_${id}`, this.scene);
    root.position.set(x, y, z);
    root.rotation.y = heading;
    const gear = new TransformNode(`planeGearRoot_${id}`, this.scene);
    gear.parent = root;
    const copies = [];
    const copy = (m, parent) => {
      const c = m.createInstance(`${m.name}_${id}`);
      c.parent = parent;
      c.isPickable = false;
      copies.push(c);
    };
    for (const m of Object.values(this.parts)) copy(m, root);
    for (const m of this.liveries[livery]) copy(m, root);
    for (const m of Object.values(this.gearParts)) copy(m, gear);
    if (still) for (const c of copies) c.freezeWorldMatrix();
    return { root, gear, copies };
  }
}

// The cabin round your seat, seen from inside: the wall with its windows, the
// seats in front of you, the lockers and the ceiling. Hung on the plane's root.
export function buildCabin(scene) {
  const s = new Solids();
  const { y: Y, r } = PLANE;
  const R = r - 0.14;
  const onWall = (y, k = 0) => Math.sqrt(Math.max(0.01, (R - k) ** 2 - (y - Y) ** 2));
  const PITCH = 1.05;
  const [w, h] = [0.2, 0.29];
  const y0 = WINDOW_Y - 0.5;
  const y1 = WINDOW_Y + 0.5;
  for (let i = -3; i <= 5; i++) {
    const z = -7.15 + 0.35 + i * PITCH;
    // The wall round this window: from the hole's edge out to its square.
    const hole = (t, k) => {
      const c = Math.cos(t);
      const q = Math.sin(t);
      const f = 1 / Math.pow(Math.abs(c) ** 3.2 + Math.abs(q) ** 3.2, 1 / 3.2);
      return [z + c * f * w * k, WINDOW_Y + q * f * h * k];
    };
    const square = (t) => {
      const c = Math.cos(t);
      const q = Math.sin(t);
      const f = Math.min((PITCH / 2) / Math.max(1e-6, Math.abs(c)), 0.5 / Math.max(1e-6, Math.abs(q)));
      return [z + c * f, WINDOW_Y + q * f];
    };
    const P = ([pz, py], back = 0) => [onWall(py, back), py, pz];
    // (All the way round, and exactly at the square's corners.)
    const corner = Math.atan2(0.5, PITCH / 2);
    const turns = [...Array.from({ length: 32 }, (_, k) => (k / 32) * Math.PI * 2), corner, Math.PI - corner, Math.PI + corner, 2 * Math.PI - corner].sort((p, q) => p - q);
    for (let k = 0; k < turns.length; k++) {
      const a = turns[k];
      const b = turns[k + 1] ?? Math.PI * 2;
      s.quad("wall", P(hole(a, 1.3)), P(hole(b, 1.3)), P(square(b)), P(square(a)), [-1, 0, 0]);
      // The frame: a raised lip, then in to the glass.
      s.quad("frame", P(hole(a, 1.3), 0.03), P(hole(b, 1.3), 0.03), P(hole(b, 1.08), 0.02), P(hole(a, 1.08), 0.02), [-1, 0, 0]);
      s.quad("frame", P(hole(a, 1.3)), P(hole(b, 1.3)), P(hole(b, 1.3), 0.03), P(hole(a, 1.3), 0.03), [0, Math.sin(a), Math.cos(a)]);
      const m = (a + b) / 2;
      s.quad("frame", P(hole(a, 1.08), 0.02), P(hole(b, 1.08), 0.02), P(hole(b, 1), -0.16), P(hole(a, 1), -0.16), [0, -Math.sin(m), -Math.cos(m)]);
    }
    // (The blind, up at the top of the window.)
    s.quad("wall", P([z - w, WINDOW_Y + h * 0.72], -0.1), P([z + w, WINDOW_Y + h * 0.72], -0.1), P([z + w, WINDOW_Y + h], -0.1), P([z - w, WINDOW_Y + h], -0.1), [-1, 0, 0]);
  }
  const [za, zb] = [-11, -1];
  const strip = (name, pts) => {
    for (let i = 0; i + 1 < pts.length; i++) {
      const [a, b] = [pts[i], pts[i + 1]];
      const n = [-(b[1] - a[1]), b[0] - a[0], 0];
      const facing = n[0] * (0 - a[0]) + n[1] * (4.6 - a[1]) < 0 ? -1 : 1;
      s.quad(name, [a[0], a[1], za], [a[0], a[1], zb], [b[0], b[1], zb], [b[0], b[1], za], [n[0] * facing, n[1] * facing, 0].map((v) => v / Math.hypot(n[0], n[1])));
    }
  };
  strip("wall", [[onWall(3.2), 3.2], [onWall(3.5), 3.5], [onWall(3.9), 3.9], [onWall(y0), y0]]);
  strip("wall", [[onWall(y1), y1], [1.55, 5.36], [1.5, 5.42]]);
  strip("locker", [[1.5, 5.42], [1.05, 5.4], [0.9, 5.5], [0.95, 5.8], [1.1, 5.9]]);
  strip("wall", [[1.1, 5.95], [0, 6.02], [-1.1, 5.95]]);
  strip("locker", [[-1.1, 5.9], [-0.95, 5.8], [-0.9, 5.5], [-1.05, 5.4], [-1.5, 5.42]]);
  strip("wall", [[-1.5, 5.42], [-1.8, 4.9], [-1.91, 4.1], [-1.7, 3.2]]);
  strip("floor", [[-1.7, 3.2], [1.7, 3.2]]);
  s.quad("wall", [-2, 3.1, zb], [2, 3.1, zb], [2, 6.1, zb], [-2, 6.1, zb], [0, 0, -1]);
  // Seats: three each side of the aisle, row after row.
  for (let i = -2; i < 5; i++) {
    const z = SEAT.z - 0.15 + i * 1.15;
    for (const x of [-1.5, -1.0, -0.5, 0.5, 1.0, 1.5]) {
      if (i === 0 && x > 0.5) continue; // (yours)
      const cx = x * 0.96;
      s.box("seat", cx - 0.22, cx + 0.22, 3.6, 3.78, z - 0.1, z + 0.42, "");
      const top = 4.72;
      s.box("seat", cx - 0.22, cx + 0.22, 3.75, top - 0.2, z - 0.2, z - 0.06, "");
      s.box("cloth", cx - 0.17, cx + 0.17, top - 0.24, top, z - 0.18, z - 0.06, "");
      s.box("frame", cx - 0.19, cx + 0.19, 4.0, 4.28, z - 0.225, z - 0.2, "");
    }
  }
  const paint = (name, c, o = {}) => plainMaterial(scene, `cabin_${name}`, rgb(...c), { roughness: 0.6, ...o });
  const mats = {
    wall: paint("wall", [0.46, 0.47, 0.49]),
    frame: paint("frame", [0.36, 0.38, 0.41], { roughness: 0.45 }),
    locker: paint("locker", [0.55, 0.55, 0.56], { roughness: 0.35 }),
    floor: paint("floor", [0.1, 0.13, 0.2], { roughness: 0.95 }),
    seat: paint("seat", [0.05, 0.13, 0.32], { roughness: 0.9 }),
    cloth: paint("cloth", [0.5, 0.52, 0.55], { roughness: 0.95 }),
  };
  for (const m of Object.values(mats)) {
    const c = m.albedoColor;
    m.emissiveColor = c.scale(0.3);
    m.backFaceCulling = false;
  }
  const root = new TransformNode("cabinRoot", scene);
  const meshes = Object.values(s.meshes("cabin", scene, mats));
  for (const m of meshes) {
    m.parent = root;
    m.receiveShadows = false;
    m.alwaysSelectAsActiveMesh = true;
  }
  root.setEnabled(false);
  return { root, meshes };
}
