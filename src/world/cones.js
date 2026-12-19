// The road works you can see (roadworks.js says where): traffic cones, a road
// works sign and a lane closed sign (with the lower speed limit) before
// each, and a lit arrow board on a trailer in the closed lane. Out in the
// country there's more: the road dug up, a digger and barriers with flashing
// lamps (roadworksSite.js).
//
// Cones have nothing solid about them: drive into one and it's knocked
// flying, tumbles and slides to a stop. Once you're well away, every cone of
// that stretch stands back in its place.
import { Matrix, Quaternion, Vector3, DynamicTexture, Color3 } from "@babylonjs/core";
import { GeometryBuilder, normalize } from "../geom.js";
import { plainMaterial, rgb } from "./materials.js";
import { COUNTRY_LIMIT, roadworks, WORKS_LIMIT } from "./roadworks.js";
import { buildSites } from "./roadworksSite.js";

const ORANGE = [1.0, 0.3, 0.03, 1];
const WHITE = [0.97, 0.97, 0.97, 1];
const BASE = [0.1, 0.1, 0.1, 1];
const CONE_H = 0.72;
const CONE_R = 0.17; // (base radius, for being hit)
const SLIDE = 9; // m/s² a knocked cone slows by
const RESET = 350; // metres away before a stretch's cones stand back up
const FONT = "Segoe UI, Helvetica, Arial, sans-serif";

export function coneMesh(scene, name = "cones") {
  const g = new GeometryBuilder();
  const colours = [];
  const paint = (c) => colours.push(...c, ...c, ...c, ...c);
  // Square rubber base.
  const b = 0.19;
  const t = 0.035;
  g.addQuad([-b, t, -b], [b, t, -b], [b, t, b], [-b, t, b], [0, 1, 0], [0, 0], [1, 0], [1, 1], [0, 1]);
  paint(BASE);
  for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const ax = nz, az = -nx; // (along the side)
    const c = [nx * b, nz * b];
    g.addQuad([c[0] - ax * b, 0, c[1] - az * b], [c[0] + ax * b, 0, c[1] + az * b], [c[0] + ax * b, t, c[1] + az * b], [c[0] - ax * b, t, c[1] - az * b], [nx, 0, nz], [0, 0], [1, 0], [1, 1], [0, 1]);
    paint(BASE);
  }
  // The cone: orange, a white reflective band, orange.
  const SIDES = 10;
  const radius = (y) => 0.15 + ((0.025 - 0.15) * (y - t)) / (CONE_H - t);
  const ring = (y0, y1, c) => {
    const r0 = radius(y0);
    const r1 = radius(y1);
    const slope = (r0 - r1) / (y1 - y0);
    for (let k = 0; k < SIDES; k++) {
      const a0 = (k / SIDES) * Math.PI * 2;
      const a1 = ((k + 1) / SIDES) * Math.PI * 2;
      const am = (a0 + a1) / 2;
      const p = (a, y, r) => [Math.sin(a) * r, y, Math.cos(a) * r];
      g.addQuad(p(a0, y0, r0), p(a1, y0, r0), p(a1, y1, r1), p(a0, y1, r1), normalize([Math.sin(am), slope, Math.cos(am)]), [0, 0], [1, 0], [1, 1], [0, 1]);
      paint(c);
    }
  };
  ring(t, 0.36, ORANGE);
  ring(0.36, 0.5, WHITE);
  ring(0.5, CONE_H, ORANGE);
  g.extra = { name: "color", stride: 4, data: new Float32Array(colours) };
  return g.toMesh(name, scene);
}

// One picture for every sign: the road works triangle (top left), the arrow
// board (top right), the lane closed board with the right lane shut and with
// the left one (bottom left, one above the other), and (bottom right) the two
// speed limits with the blue arrow below.
function signPicture(scene) {
  const S = 1024;
  const tex = new DynamicTexture("worksSigns", { width: S, height: S }, scene, true);
  tex.hasAlpha = true;
  const c = tex.getContext();
  c.clearRect(0, 0, S, S);
  c.lineJoin = "round";
  c.lineCap = "round";
  // Road works: a red-edged triangle with a man digging, over a plate.
  c.fillStyle = "#ffffff";
  c.strokeStyle = "#d4161b";
  c.lineWidth = 34;
  c.beginPath();
  c.moveTo(256, 40);
  c.lineTo(470, 380);
  c.lineTo(42, 380);
  c.closePath();
  c.fill();
  c.stroke();
  c.strokeStyle = "#111";
  c.fillStyle = "#111";
  c.lineWidth = 16;
  c.beginPath();
  c.arc(222, 196, 20, 0, Math.PI * 2);
  c.fill();
  c.beginPath();
  c.moveTo(226, 222);
  c.lineTo(248, 286); // body
  c.lineTo(222, 340); // leg
  c.moveTo(248, 286);
  c.lineTo(286, 334); // leg
  c.moveTo(232, 244);
  c.lineTo(300, 286); // arms to the spade
  c.moveTo(286, 270);
  c.lineTo(318, 318); // spade handle
  c.stroke();
  c.beginPath();
  c.moveTo(304, 322);
  c.lineTo(336, 302);
  c.lineTo(346, 330);
  c.closePath();
  c.fill();
  c.beginPath();
  c.ellipse(350, 346, 56, 22, 0, Math.PI, 0);
  c.fill();
  c.fillStyle = "#ffffff";
  c.strokeStyle = "#111";
  c.lineWidth = 8;
  c.fillRect(56, 410, 400, 92);
  c.strokeRect(56, 410, 400, 92);
  c.fillStyle = "#111";
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.font = `bold 58px ${FONT}`;
  c.fillText("Road works", 256, 458);
  // Arrow board: black, a big amber arrow pointing left (mirrored for right).
  c.fillStyle = "#111";
  c.fillRect(512, 0, 512, 512);
  c.fillStyle = "#ffb300";
  c.beginPath();
  c.moveTo(560, 256);
  c.lineTo(740, 96);
  c.lineTo(740, 196);
  c.lineTo(960, 196);
  c.lineTo(960, 316);
  c.lineTo(740, 316);
  c.lineTo(740, 416);
  c.closePath();
  c.fill();
  // Lane closed: yellow, three lanes, the closed one barred in red.
  const closedBoard = (y0, closedRight) => {
    c.fillStyle = "#f6c800";
    c.fillRect(0, y0, 512, 256);
    c.strokeStyle = "#111";
    c.lineWidth = 10;
    c.strokeRect(5, y0 + 5, 502, 246);
    c.fillStyle = "#111";
    c.font = `bold 52px ${FONT}`;
    c.fillText("LANE CLOSED", 256, y0 + 50);
    const xs = [136, 256, 376];
    xs.forEach((x, k) => {
      const shut = closedRight ? k === 2 : k === 0;
      if (shut) {
        c.fillStyle = "#d4161b";
        c.fillRect(x - 46, y0 + 120, 92, 26);
        c.fillRect(x - 13, y0 + 146, 26, 84);
      } else {
        c.fillStyle = "#111";
        c.beginPath();
        c.moveTo(x, y0 + 98);
        c.lineTo(x + 40, y0 + 150);
        c.lineTo(x + 14, y0 + 150);
        c.lineTo(x + 14, y0 + 232);
        c.lineTo(x - 14, y0 + 232);
        c.lineTo(x - 14, y0 + 150);
        c.lineTo(x - 40, y0 + 150);
        c.closePath();
        c.fill();
      }
    });
  };
  closedBoard(512, true);
  closedBoard(768, false);
  // Speed limit roundels.
  for (const [x, limit] of [[640, WORKS_LIMIT], [896, COUNTRY_LIMIT]]) {
    c.fillStyle = "#ffffff";
    c.beginPath();
    c.arc(x, 640, 122, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = "#d4161b";
    c.lineWidth = 24;
    c.beginPath();
    c.arc(x, 640, 109, 0, Math.PI * 2);
    c.stroke();
    c.fillStyle = "#111";
    c.font = `bold 104px ${FONT}`;
    c.fillText(String(limit), x, 646);
  }
  // Pass this side: a blue disc with a white arrow pointing down to the left.
  c.fillStyle = "#ffffff";
  c.beginPath();
  c.arc(640, 896, 122, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = "#0b57b8";
  c.beginPath();
  c.arc(640, 896, 114, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = "#ffffff";
  c.save();
  c.translate(640, 896);
  c.rotate(Math.PI / 4);
  c.beginPath();
  for (const [x, y] of [[0, 84], [50, 24], [17, 24], [17, -80], [-17, -80], [-17, 24], [-50, 24]]) c.lineTo(x, y);
  c.closePath();
  c.fill();
  c.restore();
  tex.update();
  return tex;
}

export class Roadworks {
  constructor(scene, world, colliders) {
    this.world = world;
    this.zones = roadworks();
    this.cones = [];
    this.dirty = false;
    this._m = new Matrix();
    this._q = new Quaternion();
    this._p = new Vector3();
    const total = this.zones.reduce((n, z) => n + z.cones.length, 0);
    if (!total) return;

    const mesh = coneMesh(scene);
    mesh.material = plainMaterial(scene, "coneMat", rgb(1, 1, 1), { roughness: 0.55 });
    mesh.material.emissiveColor = new Color3(0.06, 0.03, 0.01);
    mesh.isPickable = false;
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.receiveShadows = true;
    this.mesh = mesh;
    this.matrices = new Float32Array(total * 16);
    for (const z of this.zones) {
      z.knocked = 0;
      z.cones = z.cones.map((h) => {
        const cone = { zone: z, home: h, x: h.x, y: h.y, z: h.z, yaw: h.yaw, tilt: 0, vx: 0, vz: 0, spin: 0, moving: false, knocked: false, index: this.cones.length };
        this.cones.push(cone);
        this._write(cone);
        return cone;
      });
    }
    mesh.thinInstanceSetBuffer("matrix", this.matrices, 16, false);

    this._signs(scene, colliders);
  }

  _write(cone) {
    Quaternion.RotationYawPitchRollToRef(cone.yaw, cone.tilt, 0, this._q);
    // (Lying down it rests on its side, a little above the road.)
    this._p.set(cone.x, cone.y + Math.sin(cone.tilt) * 0.13, cone.z);
    Matrix.ComposeToRef(Vector3.OneReadOnly, this._q, this._p, this._m);
    this._m.copyToArray(this.matrices, cone.index * 16);
    this.dirty = true;
  }

  _signs(scene, colliders) {
    const tex = signPicture(scene);
    const mat = plainMaterial(scene, "worksSignMat", rgb(1, 1, 1), { roughness: 0.5 });
    mat.albedoTexture = tex;
    mat.useAlphaFromAlbedoTexture = true;
    mat.transparencyMode = 1; // (alpha test: the triangle's corners are see-through)
    mat.emissiveTexture = tex;
    mat.emissiveColor = new Color3(0.3, 0.3, 0.3);
    mat.backFaceCulling = false;
    const lit = plainMaterial(scene, "worksArrowMat", rgb(1, 1, 1), { roughness: 0.5 });
    lit.albedoTexture = tex;
    lit.emissiveTexture = tex;
    lit.emissiveColor = new Color3(0.9, 0.9, 0.9);
    const boards = new GeometryBuilder();
    const arrows = new GeometryBuilder();
    const frames = new GeometryBuilder();
    const steel = plainMaterial(scene, "worksPostMat", rgb(0.45, 0.46, 0.48), { metallic: 0.6, roughness: 0.45 });
    const box = (g, c, right, fwd, a0, a1, y0, y1, d0, d1) => {
      const P = (a, y, d) => [c[0] + right[0] * a + fwd[0] * d, c[1] + y, c[2] + right[2] * a + fwd[2] * d];
      const q = [P(a0, y0, d0), P(a1, y0, d0), P(a1, y0, d1), P(a0, y0, d1), P(a0, y1, d0), P(a1, y1, d0), P(a1, y1, d1), P(a0, y1, d1)];
      for (const [a, b, cc, dd] of [[0, 1, 5, 4], [2, 3, 7, 6], [1, 2, 6, 5], [3, 0, 4, 7], [4, 5, 6, 7]]) {
        const e1 = [q[b][0] - q[a][0], q[b][1] - q[a][1], q[b][2] - q[a][2]];
        const e2 = [q[dd][0] - q[a][0], q[dd][1] - q[a][1], q[dd][2] - q[a][2]];
        const n = normalize([e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]);
        g.addQuad(q[a], q[b], q[cc], q[dd], n, [0, 0], [1, 0], [1, 1], [0, 1]);
        g.addQuad(q[a], q[dd], q[cc], q[b], [-n[0], -n[1], -n[2]], [0, 0], [1, 0], [1, 1], [0, 1]);
      }
    };
    // A board facing the oncoming traffic, showing part of the picture
    // (u0..u1, v0..v1 in pixels of the 1024 picture, top down).
    const board = (g, c, right, back, w, y0, y1, [px0, py0, px1, py1], mirror = false) => {
      const P = (a, y) => [c[0] + right[0] * a + back[0] * 0.06, c[1] + y, c[2] + right[2] * a + back[2] * 0.06];
      let u0 = px0 / 1024;
      let u1 = px1 / 1024;
      if (mirror) [u0, u1] = [u1, u0];
      const v0 = 1 - py1 / 1024;
      const v1 = 1 - py0 / 1024;
      g.addQuad(P(-w / 2, y0), P(w / 2, y0), P(w / 2, y1), P(-w / 2, y1), back, [u0, v0], [u1, v0], [u1, v1], [u0, v1]);
    };
    for (const z of this.zones) {
      for (const s of z.signs) {
        const c = [s.x, s.y, s.z];
        const fwd = [s.fx, 0, s.fz]; // the way the traffic goes
        const back = [-s.fx, 0, -s.fz]; // towards the drivers
        const right = [s.fz, 0, -s.fx]; // the drivers' right
        const y = s.y;
        const foot = z.country ? -0.6 : 0; // (on grass: the posts go into the ground)
        const solid = (a, d, r) => colliders.addCircle(c[0] + right[0] * a + fwd[0] * d, c[2] + right[2] * a + fwd[2] * d, r, y - 2.5, y + 2.5);
        if (s.kind === "works") {
          board(boards, c, right, back, 1.3, 1.0, 2.3, [0, 0, 512, 512]);
          for (const a of [-0.45, 0.45]) {
            box(frames, c, right, fwd, a - 0.04, a + 0.04, foot, 1.9, 0.08, 0.16);
            solid(a, 0.12, 0.12);
          }
        } else if (s.kind === "closed") {
          board(boards, c, right, back, 2.4, 1.0, 2.2, z.closedOnRight ? [0, 512, 512, 768] : [0, 768, 512, 1024]);
          board(boards, c, right, back, 1.0, 2.3, 3.3, z.limit === COUNTRY_LIMIT ? [770, 514, 1022, 766] : [514, 514, 766, 766]);
          for (const a of [-1.0, 1.0]) {
            box(frames, c, right, fwd, a - 0.05, a + 0.05, foot, 3.0, 0.08, 0.18);
            solid(a, 0.13, 0.13);
          }
        } else {
          // Arrow board on a trailer, pointing away from the closed lane.
          board(arrows, c, right, back, 1.7, 1.0, 2.7, [512, 0, 1024, 512], !z.closedOnRight);
          box(frames, c, right, fwd, -0.9, 0.9, 0.35, 1.0, 0.05, 2.2);
          box(frames, c, right, fwd, -0.9, 0.9, 0.95, 2.75, 0.07, 0.17);
          solid(0, 1.1, 1.0);
        }
      }
    }
    this._sites(scene, colliders, boards, board);
    const keep = (g, name, m) => {
      const mesh = g.toMesh(name, scene);
      mesh.material = m;
      mesh.isPickable = false;
      mesh.freezeWorldMatrix();
      return mesh;
    };
    keep(boards, "worksSigns", mat);
    keep(arrows, "worksArrows", lit);
    keep(frames, "worksFrames", steel);
  }

  // What stands in the closed lanes out in the country, and the blue arrows there.
  _sites(scene, colliders, boards, board) {
    const zones = this.zones.filter((z) => z.country);
    if (!zones.length) return;
    const place = (z, u, y, w) => {
      const { p } = z.spot(u, w);
      return [p[0], p[1] + y, p[2]];
    };
    const turn = (z, u, y, w) => {
      const { tx, tz } = z.spot(0, 0);
      return [tx * u + tz * z.side * w, y, tz * u - tx * z.side * w];
    };
    const { sites, lamps, boards: arrows } = buildSites(scene, zones, place, turn, (x, z, r, y0, y1) => colliders.addCircle(x, z, r, y0, y1));
    const paint = plainMaterial(scene, "worksSiteMat", rgb(1, 1, 1), { roughness: 0.6 });
    this.lampMat = plainMaterial(scene, "worksLampMat", rgb(0.9, 0.35, 0.02), { roughness: 0.3 });
    lamps.material = this.lampMat;
    for (const m of [...sites, lamps]) {
      m.isPickable = false;
      m.freezeWorldMatrix();
    }
    // (Each casts its shadow only while you're near: main.js.)
    this.nearCasters = sites.map((m, i) => {
      m.material = paint;
      m.receiveShadows = true;
      return { box: zones[i].box, meshes: [m] };
    });
    for (const { zone, u, y, w } of arrows) {
      const { p, tx, tz } = zone.spot(u, w);
      board(boards, p, [tz, 0, -tx], [-tx, 0, -tz], 0.9, y - 0.45, y + 0.45, [514, 770, 766, 1022], !zone.closedOnRight);
    }
  }

  // Every frame: cones the car runs into are knocked flying; knocked ones
  // slide and fall; a stretch you've left well behind is put back.
  update(dt, vehicle, driving) {
    if (!this.mesh) return;
    if (this.lampMat) {
      // (The barriers' lamps flash, about once a second.)
      this.time = ((this.time ?? 0) + dt) % 1.1;
      const b = this.time < 0.5 ? 2.6 : 0.12;
      this.lampMat.emissiveColor.set(b, b * 0.42, b * 0.03);
    }
    const vx0 = vehicle.x;
    const vz0 = vehicle.z;
    const fx = Math.sin(vehicle.heading);
    const fz = Math.cos(vehicle.heading);
    for (const z of this.zones) {
      const [x0, z0, x1, z1] = z.box;
      const near = vx0 > x0 - 30 && vx0 < x1 + 30 && vz0 > z0 - 30 && vz0 < z1 + 30;
      if (near && driving) {
        const r = (vehicle.hitRadius ?? 1) + CONE_R;
        for (const cone of z.cones) {
          if (Math.abs(cone.y - vehicle.y) > 2) continue;
          for (const o of vehicle.hitOffsets ?? [0]) {
            const cx = vx0 + fx * o;
            const cz = vz0 + fz * o;
            const dx = cone.x - cx;
            const dz = cone.z - cz;
            const d = Math.hypot(dx, dz);
            if (d >= r) continue;
            // Off it goes: the car's way, a little outwards, and spinning.
            const speed = Math.hypot(vehicle.vx, vehicle.vz);
            const out = d > 1e-3 ? [dx / d, dz / d] : [fz, -fx];
            const push = Math.max(2.5, speed * (0.55 + 0.35 * Math.random()));
            cone.vx = vehicle.vx * 0.75 + out[0] * push * 0.5;
            cone.vz = vehicle.vz * 0.75 + out[1] * push * 0.5;
            cone.spin = (Math.random() - 0.5) * 14;
            cone.moving = true;
            if (!cone.knocked) {
              cone.knocked = true;
              z.knocked++;
            }
            cone.x += out[0] * (r - d);
            cone.z += out[1] * (r - d);
            break;
          }
        }
      }
      // A stretch left well behind: every cone back in its place.
      if (z.knocked && !near) {
        const far = Math.max(x0 - vx0, vx0 - x1, z0 - vz0, vz0 - z1);
        if (far > RESET) {
          for (const cone of z.cones) {
            Object.assign(cone, { x: cone.home.x, y: cone.home.y, z: cone.home.z, yaw: cone.home.yaw, tilt: 0, vx: 0, vz: 0, spin: 0, moving: false, knocked: false });
            this._write(cone);
          }
          z.knocked = 0;
        }
      }
    }
    for (const cone of this.cones) {
      if (!cone.moving) continue;
      const v = Math.hypot(cone.vx, cone.vz);
      if (v < 0.05 && cone.tilt >= Math.PI / 2) {
        cone.moving = false;
        continue;
      }
      const slow = Math.max(0, v - SLIDE * dt) / (v || 1);
      cone.vx *= slow;
      cone.vz *= slow;
      cone.x += cone.vx * dt;
      cone.z += cone.vz * dt;
      cone.yaw += cone.spin * dt;
      cone.spin *= Math.max(0, 1 - 2 * dt);
      cone.tilt = Math.min(Math.PI / 2, cone.tilt + 9 * dt);
      // (On whatever it has slid onto, at its own level.)
      cone.y = this.world.getHeight(cone.x, cone.z, cone.y + 0.5);
      this._write(cone);
    }
    if (this.dirty) {
      this.mesh.thinInstanceBufferUpdated("matrix");
      this.dirty = false;
    }
  }
}
