import { Color3, DynamicTexture, GetTextureDataAsync, Mesh, MeshBuilder, Matrix, PBRMaterial, Ray, Texture, TransformNode, Vector3, VertexBuffer } from "@babylonjs/core";
import { GeometryBuilder, normalize, cross, add, sub, scale } from "../geom.js";
import { clamp, lerp, smoothstep } from "../noise.js";
import { speedLimitAt } from "../world/trafficLights.js";
import { STYLES, satnavDesign, drawSatnav } from "./satnav.js";
import { drawRearScreen, pictureArea } from "./rearScreen.js";
import { distText } from "../navGuide.js";
import { cabinStyle, LINING } from "./cabinStyle.js";
import { drawControls, drawDashcam } from "./cabinScreens.js";
import { Hands } from "./hands.js";

// The cockpit for the downloaded vehicles, which come with no interior: one kit
// of parts built in code (dashboard, steering wheel, live dials, a sat nav
// screen (satnav.js: each vehicle has its own), heater controls and knobs, a
// start button, a dashcam on the windscreen (cabinScreens.js draws those two),
// pillars, roof lining, door tops and a mirror), shaped to each vehicle from
// measurements of its own windows. It is shown only from the driver's seat.
// How it looks (colours, dials, wheel, trim, night lights) depends on the kind
// of vehicle: cabinStyle.js.

const DEG = Math.PI / 180;
// The cockpit is squeezed into this nearest sliver of the depth range (see Cabin).
const KIT_DEPTH = 0.02;
const ADD_ON = [0.35, -0.13, 0.72]; // the concept car's own screen, from the driver's eye (metres right, up, ahead)
const tanD = (deg) => Math.tan(deg * DEG);
const atanD = (y, x) => Math.atan2(y, x) / DEG;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const rightOf = (n) => normalize(sub([1, 0, 0], scale(n, n[0])));
const upOf = (n) => normalize(cross(rightOf(n), n));
const xs = (a, b, n) => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1));

// Three kinds of cockpit. Distances are metres ahead of the eye.
//   wheelR: steering wheel radius   column: its tilt from upright (degrees)
const SHAPES = {
  car: { wheelR: 0.185, column: 24, wheelD: 0.42, lip: 0.6, clusterW: 0.27, screenW: 0.15, mirrorW: 0.19, visorW: 0.38, console: 0.11 },
  van: { wheelR: 0.205, column: 34, wheelD: 0.44, lip: 0.62, clusterW: 0.29, screenW: 0.17, mirrorW: 0.21, visorW: 0.42, console: 0.13 },
  bus: { wheelR: 0.26, column: 58, wheelD: 0.47, lip: 0.76, clusterW: 0.34, screenW: 0.19, mirrorW: 0.24, visorW: 0.5, console: 0 },
};

// Colours (linear) of the parts: dark and matt, so nothing glares.
const DASH = [0.035, 0.036, 0.04];
const TRIM = [0.055, 0.055, 0.06];
const VENT = [0.01, 0.01, 0.012];
const SLAT = [0.09, 0.09, 0.1];
const SEAL = [0.012, 0.012, 0.012];
const RIM = [0.022, 0.022, 0.025];
const SPOKE = [0.2, 0.2, 0.22];
const MARK = [0.5, 0.48, 0.44];
const shade = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
// The kit's light and shade are baked into its colours (light from above and
// ahead, through the windscreen), so drawing it costs next to nothing.
const LIGHT = normalize([0.2, 0.75, 0.6]);
const lit = (n) => 0.4 + 0.6 * Math.max(0, dot(n, LIGHT));

// GeometryBuilder plus a colour per vertex. Every face is turned toward the
// driver's eye, the only place the kit is ever seen from.
class Kit extends GeometryBuilder {
  constructor(eye, flat = false) {
    super();
    this.eye = eye;
    this.flat = flat; // (no baked shading: for the night lights)
    this.colours = [];
    this.colour = DASH;
  }

  addVertex(p, n, uv) {
    const k = this.flat ? 1 : lit(n);
    this.colours.push(this.colour[0] * k, this.colour[1] * k, this.colour[2] * k, 1);
    return super.addVertex(p, n, uv);
  }

  facing(p, n) {
    return dot(n, sub(this.eye, p)) < 0 ? scale(n, -1) : n;
  }

  quad(p0, p1, p2, p3, colour) {
    this.colour = colour;
    const n = this.facing(p0, normalize(cross(sub(p1, p0), sub(p3, p0))));
    this.addQuad(p0, p1, p2, p3, n, [0, 0], [1, 0], [1, 1], [0, 1]);
  }

  // A smooth surface through a grid of points: rows[i][j], i along a profile.
  sheet(rows, colour) {
    this.colour = colour;
    const ni = rows.length;
    const nj = rows[0].length;
    const idx = [];
    for (let i = 0; i < ni; i++) {
      for (let j = 0; j < nj; j++) {
        const a = sub(rows[Math.min(i + 1, ni - 1)][j], rows[Math.max(i - 1, 0)][j]);
        const b = sub(rows[i][Math.min(j + 1, nj - 1)], rows[i][Math.max(j - 1, 0)]);
        idx.push(this.addVertex(rows[i][j], this.facing(rows[i][j], normalize(cross(a, b))), [j / (nj - 1), i / (ni - 1)]));
      }
    }
    for (let i = 0; i < ni - 1; i++) {
      for (let j = 0; j < nj - 1; j++) {
        const p = rows[i][j];
        const n = this.facing(p, normalize(cross(sub(rows[i][j + 1], p), sub(rows[i + 1][j], p))));
        const a = idx[i * nj + j];
        const c = idx[(i + 1) * nj + j + 1];
        this.addTriangle(a, idx[i * nj + j + 1], c, n);
        this.addTriangle(a, c, idx[(i + 1) * nj + j], n);
      }
    }
  }

  // A box (centre c, half-size along u, v, w): only the faces turned to the eye.
  box(c, u, v, w, colour) {
    for (const [a, b, d] of [[u, v, w], [v, w, u], [w, u, v]]) {
      for (const s of [1, -1]) {
        const fc = add(c, scale(a, s));
        if (dot(scale(a, s), sub(this.eye, fc)) <= 0) continue;
        this.quad(add(add(fc, b), d), add(sub(fc, b), d), sub(sub(fc, b), d), sub(add(fc, b), d), colour);
      }
    }
  }

  // A short round knob or button: its back at c, standing out `depth` along n
  // (toward the driver), radius r, `seg` sides.
  cyl(c, n, r, depth, seg, side, cap) {
    const u = rightOf(n);
    const v = upOf(n);
    const ring = (d) =>
      Array.from({ length: seg }, (_, i) => {
        const a = (i / seg) * Math.PI * 2;
        return add(add(c, scale(n, d)), add(scale(u, Math.cos(a) * r), scale(v, Math.sin(a) * r)));
      });
    const back = ring(0);
    const front = ring(depth);
    for (let i = 0; i < seg; i++) {
      const j = (i + 1) % seg;
      // (Only the sides turned to the eye.)
      const mid = scale(add(front[i], front[j]), 0.5);
      if (dot(sub(mid, add(c, scale(n, depth))), sub(this.eye, mid)) < 0) continue;
      this.quad(back[i], back[j], front[j], front[i], side);
    }
    this.colour = cap;
    const top = add(c, scale(n, depth));
    const nn = this.facing(top, n);
    const centre = this.addVertex(top, nn, [0.5, 0.5]);
    const idx = front.map((p) => this.addVertex(p, nn, [0, 0]));
    for (let i = 0; i < seg; i++) this.addTriangle(centre, idx[i], idx[(i + 1) % seg], nn);
  }

  toMesh(name, scene) {
    this.extra = { name: VertexBuffer.ColorKind, stride: 4, data: this.colours };
    return super.toMesh(name, scene);
  }
}

// ---------- Measuring a vehicle ----------------------------------------------------

const fits = new Map();

// Where the driver sits and where the windows are, measured once per vehicle
// by casting rays at its own model (in the vehicle's own space, standing at the
// origin facing +z). Returns null if no windscreen is found.
export function measureCockpit(id, body, meshes, geometry) {
  if (!fits.has(id)) {
    let fit = null;
    try {
      fit = survey(body, meshes, geometry);
    } catch (err) {
      console.warn("cockpit measuring failed for", id, err);
    }
    fits.set(id, fit);
  }
  return fits.get(id);
}

function survey(body, meshes, g) {
  const glass = meshes.filter((m) => /^car_Glass/.test(m.name));
  const solid = meshes.filter((m) => /^car_(Panel|Headlight)/.test(m.name));
  if (!glass.length || !solid.length || !g.height) return null;
  const hw = g.halfWidth ?? 1;
  const wm = body.computeWorldMatrix(true);
  for (const m of meshes) m.computeWorldMatrix(true);
  const ray = new Ray(new Vector3(), new Vector3(0, 0, 1), 15);
  const dir = new Vector3();
  const hit = { kind: 0, x: 0, y: 0, z: 0 };
  // What a ray from o along d meets first: 1 glass, 2 body, 0 nothing.
  const cast = (ox, oy, oz, dx, dy, dz) => {
    dir.set(dx, dy, dz).normalize();
    Vector3.TransformCoordinatesFromFloatsToRef(ox, oy, oz, wm, ray.origin);
    Vector3.TransformNormalToRef(dir, wm, ray.direction);
    let best = Infinity;
    hit.kind = 0;
    for (const m of glass) {
      const p = ray.intersectsMesh(m, false);
      if (p.hit && p.distance < best) {
        best = p.distance;
        hit.kind = 1;
      }
    }
    for (const m of solid) {
      const p = ray.intersectsMesh(m, false);
      if (p.hit && p.distance < best) {
        best = p.distance;
        hit.kind = 2;
      }
    }
    if (hit.kind) {
      hit.x = ox + dir.x * best;
      hit.y = oy + dir.y * best;
      hit.z = oz + dir.z * best;
    }
    return hit;
  };
  const point = () => ({ x: hit.x, y: hit.y, z: hit.z });

  // Left-hand drive: the models are American, and vehicles cross borders.
  const ex = -clamp(hw * 0.4, 0.3, 0.5);

  // 1. The windscreen: rays from in front, back along the driver's line, at
  // every height. The tallest stretch of glass is the windscreen (headlight
  // covers and roof lights are short); a wiper or two may interrupt it.
  let run = null;
  let best = null;
  let miss = 0;
  for (let y = 0.25 * g.height; y <= g.height + 0.06; y += 0.02) {
    const h = cast(ex, y, g.front + 1, 0, 0, -1);
    if (h.kind === 1) {
      if (!run) run = { lo: { y, z: h.z }, hi: null };
      run.hi = { y, z: h.z };
      miss = 0;
      if (!best || run.hi.y - run.lo.y > best.hi.y - best.lo.y) best = run;
    } else if (run && ++miss > 2) {
      run = null;
      miss = 0;
    }
  }
  if (!best || best.hi.y - best.lo.y < 0.12) return null;
  const B = best.lo;
  const T = best.hi;

  // 2. The eye: far enough back and high enough that the windscreen's lower
  // edge is about 14 degrees below eye level (so the dash takes no more than
  // the bottom third of the view) and its top edge about 20 degrees above. A
  // tall windscreen (a bus) seats you higher, up to 60% of the way up it.
  const H = T.y - B.y;
  const L = Math.max(0, B.z - T.z);
  let D = clamp((H + tanD(20) * L) / (tanD(14) + tanD(20)), 0.55, 1.3);
  let ey = B.y + Math.max(D * tanD(14), Math.min(0.6 * H, H - (D - L) * tanD(20)));
  let roof = ey + 0.3;
  let open = true; // no roof found over the head: a convertible with its top down
  // Keep the head under the roof; a low roof (a sports car) moves the seat
  // forward instead, so the dash still sits low in the view.
  for (let i = 0; i < 2; i++) {
    const up = cast(ex, ey, B.z - D, 0, 1, 0);
    if (up.kind) {
      roof = up.y;
      open = false;
    }
    ey = Math.min(ey, roof - 0.08);
    D = clamp(Math.min(D, (ey - B.y) / tanD(14)), 0.55, 1.3);
  }
  const ez = B.z - D;
  // Some models have solid parts inside the cab (a dash or engine cover) that
  // would hide the road: sit higher until the windscreen is in clear view.
  const clear = () =>
    [0.35, 0.6, 0.85].every((t) => {
      const ty = B.y + t * H;
      const tz = B.z + t * (T.z - B.z);
      const h = cast(ex, ey, ez, 0, ty - ey, tz - ez);
      return h.kind !== 2 || Math.hypot(h.y - ey, h.z - ez) > Math.hypot(ty - ey, tz - ez) - 0.05;
    });
  for (let i = 0; i < 8 && ey + 0.04 < roof - 0.08 && !clear(); i++) ey += 0.04;
  const aB = atanD(ey - B.y, B.z - ez);
  const aT = T.z - ez > 0.05 ? atanD(T.y - ey, T.z - ez) : 60;

  // 3. Pillars: sweep sideways from the eye, just above the dash and just
  // under the roof, for where the glass stops (inner edge) and starts again
  // (outer edge). A pillar near the middle is a split windscreen's.
  const sweep = (s, pitch) => {
    const cp = Math.cos(pitch * DEG);
    const sp = Math.sin(pitch * DEG);
    const at = (yaw) => cast(ex, ey, ez, s * Math.sin(yaw * DEG) * cp, sp, Math.cos(yaw * DEG) * cp);
    const edges = [];
    let prevYaw = 0;
    let prev = at(0).kind === 1;
    for (let yaw = 3; yaw <= 84 && edges.length < 4; yaw += 3) {
      const now = at(yaw).kind === 1;
      if (now !== prev) {
        let a = prevYaw;
        let b = yaw;
        for (let i = 0; i < 6; i++) {
          const m = (a + b) / 2;
          if ((at(m).kind === 1) === prev) a = m;
          else b = m;
        }
        // The point on the pillar's side of the edge.
        const h = at(prev ? b : a);
        edges.push({ inner: prev, p: h.kind ? point() : null });
      }
      prev = now;
      prevYaw = yaw;
    }
    // Only real pillars of the windscreen's frame: not a wiper (too thin) or
    // a door pillar further back.
    const pillars = [];
    for (let i = 0; i < edges.length; i++) {
      if (!edges[i].inner || !edges[i].p) continue;
      const out = edges[i + 1] && !edges[i + 1].inner ? edges[i + 1].p : null;
      const p = edges[i].p;
      if (p.z < T.z - 0.25) continue;
      if (out && Math.hypot(out.x - p.x, out.y - p.y, out.z - p.z) < 0.025) continue;
      pillars.push({ inner: p, outer: out });
    }
    const centre = pillars.find((p) => Math.abs(p.inner.x) < 0.25 * hw) ?? null;
    return { a: pillars.find((p) => p !== centre) ?? null, centre };
  };
  const pillars = { left: null, right: null, centre: null };
  const same = (a, b) => Math.abs(a.inner.x - b.inner.x) < 0.35;
  for (const [key, s] of [["left", -1], ["right", 1]]) {
    const low = sweep(s, -(aB - 4));
    const high = sweep(s, Math.min(aT - 4, 25));
    if (low.a && high.a && same(low.a, high.a)) pillars[key] = { low: low.a, high: high.a };
    if (low.centre && high.centre) pillars.centre = { low: low.centre, high: high.centre };
  }
  // The models are symmetrical: a pillar found on one side only is copied.
  const flip = (pl) => {
    const f = (p) => p && { x: -p.x, y: p.y, z: p.z };
    return { low: { inner: f(pl.low.inner), outer: f(pl.low.outer) }, high: { inner: f(pl.high.inner), outer: f(pl.high.outer) } };
  };
  if (!pillars.left && pillars.right) pillars.left = flip(pillars.right);
  if (!pillars.right && pillars.left) pillars.right = flip(pillars.left);

  // 4. Window sills each side, at the seat and further forward.
  const zWin = B.z + ((ey - B.y) / Math.max(H, 0.01)) * (T.z - B.z); // windscreen at eye height
  const sill = (s, z) => {
    const at = (p) => cast(ex, ey, z, s * Math.cos(p * DEG), Math.sin(p * DEG), 0);
    let prev = at(-70).kind === 1;
    let prevP = -70;
    for (let p = -64; p <= 40; p += 4) {
      const now = at(p).kind === 1;
      if (now && !prev) {
        let a = prevP;
        let b = p;
        for (let i = 0; i < 6; i++) {
          const m = (a + b) / 2;
          if (at(m).kind === 1) b = m;
          else a = m;
        }
        at(b);
        return { x: hit.x, y: hit.y, z };
      }
      prev = now;
      prevP = p;
    }
    return null;
  };
  const zFwd = Math.min(ez + 0.4 * D, zWin - 0.08);
  // (The one further forward only counts if it carries on the same line.)
  const sillPair = (s) => {
    const a = sill(s, ez);
    const b = sill(s, zFwd);
    return a && b && (Math.abs(a.y - b.y) > 0.12 || Math.abs(a.x - b.x) > 0.15) ? [a, null] : [a, b];
  };
  const sills = { left: sillPair(-1), right: sillPair(1) };

  return {
    eye: new Vector3(ex, ey, ez),
    // A bus or cab-over truck has its windscreen right at the front.
    shape: g.length > 6.2 && g.front - B.z < 0.7 ? "bus" : g.height > 1.9 ? "van" : "car",
    base: B,
    top: T,
    aB,
    aT,
    roof,
    open,
    hw,
    pillars,
    sills,
    paint: null,
  };
}

// The body colour where a ray from outside meets the driver's door below the
// window, read once from the paint picture, for the door tops inside.
// (The pictures are compressed in graphics memory, so a small copy is read.)
export async function samplePaint(body, meshes, fit) {
  const solid = meshes.filter((m) => /^car_Panel/.test(m.name));
  const wm = body.computeWorldMatrix(true);
  const sill = fit.sills.left[0] ?? fit.sills.left[1];
  const y = sill ? sill.y : fit.eye.y - 0.3;
  const colours = [];
  const N = 64;
  const pictures = new Map();
  // Nine spots on the door; the middle colour wins, so a stripe or a badge can't.
  for (const dy of [0.1, 0.25, 0.4]) {
    for (const dz of [-0.25, 0, 0.25]) {
      const ray = new Ray(Vector3.TransformCoordinates(new Vector3(-(fit.hw + 1), y - dy, fit.eye.z + dz), wm), Vector3.TransformNormal(new Vector3(1, 0, 0), wm), 3);
      let pick = null;
      for (const m of solid) {
        const p = ray.intersectsMesh(m, false);
        if (p.hit && (!pick || p.distance < pick.distance)) pick = p;
      }
      const mat = pick?.pickedMesh?.material;
      if (!mat) continue;
      const tint = mat.albedoColor ?? Color3.White();
      let rgb = [1, 1, 1];
      const uv = mat.albedoTexture && pick.getTextureCoordinates();
      if (uv) {
        if (!pictures.has(mat.albedoTexture)) pictures.set(mat.albedoTexture, await GetTextureDataAsync(mat.albedoTexture, N, N));
        const data = pictures.get(mat.albedoTexture);
        const i = (clamp(Math.floor(uv.y * N), 0, N - 1) * N + clamp(Math.floor(uv.x * N), 0, N - 1)) * 4;
        rgb = [data[i] / 255, data[i + 1] / 255, data[i + 2] / 255].map((v) => v ** 2.2);
      }
      colours.push([rgb[0] * tint.r, rgb[1] * tint.g, rgb[2] * tint.b]);
    }
  }
  if (!colours.length) return null;
  // The colour most of the spots agree on (not a stripe, a badge or a sign).
  const near = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < 0.12;
  const votes = colours.map((c) => colours.filter((d) => near(c, d)).length);
  return colours[votes.indexOf(Math.max(...votes))];
}

// ---------- The kit ----------------------------------------------------------------

const FONT = "-apple-system, 'Segoe UI', Helvetica, Arial, sans-serif";
const A0 = 135 * DEG; // dials run clockwise from bottom left...
const SWEEP = 270 * DEG; // ...to bottom right

// Unlit: shows the picture as drawn whatever the light, so it reads at night.
function glowMaterial(scene, name, texture) {
  const m = new PBRMaterial(name, scene);
  m.unlit = true;
  m.albedoTexture = texture;
  m.albedoColor = new Color3(0.9, 0.9, 0.9);
  m.backFaceCulling = false;
  m.fogEnabled = false;
  return m;
}

export class Cabin {
  constructor(scene, { vehicle, fuel, damage, daynight, settings, minimap, navGuide = null, navView = null }) {
    this.scene = scene;
    this.vehicle = vehicle;
    this.fuel = fuel;
    this.damage = damage;
    this.daynight = daynight;
    this.settings = settings;
    this.minimap = minimap;
    this.navGuide = navGuide;
    this.navView = navView;
    // The cockpit is drawn after the world (rendering group 1) and must always
    // be in front of the vehicle's own inside. It used to wipe the depth
    // half way through each frame for that, which made iPads flicker black
    // (their graphics chips draw in tiles, and a wipe part way through upsets
    // that). Instead it is squeezed into the nearest sliver of the depth range,
    // as games draw a first-person weapon: nothing more than 3 cm from your
    // eye can come in front of it, and its own parts still sort among
    // themselves. (`depthSqueeze` false goes back to the wipe, for checking.)
    this.depthSqueeze = !!scene.getEngine()._gl;
    const gl = scene.getEngine()._gl;
    const reverse = scene.getEngine().useReverseDepthBuffer;
    const squeeze = (on) => {
      scene.setRenderingAutoClearDepthStencil(1, !on, !on, !on);
      this._squeezing = on;
    };
    squeeze(this.depthSqueeze);
    scene.onBeforeRenderingGroupObservable.add(() => {
      if (this.depthSqueeze !== this._squeezing) squeeze(this.depthSqueeze);
      if (this.depthSqueeze) gl.depthRange(reverse ? 1 - KIT_DEPTH : 0, reverse ? 1 : KIT_DEPTH);
    }, 1 << 1);
    scene.onAfterRenderingGroupObservable.add(() => {
      if (this.depthSqueeze) gl.depthRange(0, 1);
    }, 1 << 1);
    this.root = new TransformNode("cabin", scene);
    this.root.setEnabled(false);
    this.parts = [];
    this.car = null;
    this.shown = false;
    this.spin = null;
    // The driver's hands on the wheel (hands.js), in every vehicle.
    this.hands = new Hands(scene);

    // One material for the whole kit, dark and matt, unlit: its shading is in
    // the vertex colours. (Lit, it cost a millisecond or two a frame, as it
    // covers a third of the screen.) It just dims as night falls.
    this.trimMat = glowMaterial(scene, "cabinTrim", null);
    this.trimMat.albedoColor.set(1, 1, 1);
    this.light = -1;
    // (The mirror is dark glass. A real view behind, even small and every
    // third frame, cost 8 ms a frame on High, so there isn't one.)

    // Instrument cluster and centre screen: pictures drawn in code, glowing so
    // they read at night. (No mipmaps: they are always seen close up.)
    this.cluster = new DynamicTexture("cabinCluster", { width: 512, height: 256 }, scene, false, Texture.BILINEAR_SAMPLINGMODE);
    this.clusterMat = glowMaterial(scene, "cabinClusterMat", this.cluster);
    this.screenMat = glowMaterial(scene, "cabinScreenMat", null);
    // The picture from the camera on the back, over part of the screen while
    // you reverse (setRear, rearScreen.js).
    this.rearMat = glowMaterial(scene, "cabinRearMat", null);
    this.rear = null;
    this.rearMesh = null;
    this.rearOn = false;
    this._blank(this.cluster);
    // The sat nav's picture is made to suit each vehicle's (setCar).
    this.screen = null;
    this.design = satnavDesign(null);
    this._makeScreen();
    this.odometer = 0; // metres driven in this vehicle (a taxi's fare)
    // The dial faces (numbers and marks) are drawn once into here, then copied
    // under the needles at each redraw.
    this.face = document.createElement("canvas");
    this.face.width = 512;
    this.face.height = 256;
    this.shownDials = { speed: -1, rev: -1, fuel: -1, gear: -1, warn: -1, mph: null, electric: null, top: 0, redline: 0, style: null };
    this.style = cabinStyle(null);
    // The heater controls under the screen, and the dashcam's little screen.
    this.controls = new DynamicTexture("cabinControls", { width: 384, height: 96 }, scene, false, Texture.BILINEAR_SAMPLINGMODE);
    this.controlsMat = glowMaterial(scene, "cabinControlsMat", this.controls);
    this._blank(this.controls);
    this.controlsLit = null;
    this.dashcam = new DynamicTexture("cabinDashcam", { width: 192, height: 112 }, scene, false, Texture.BILINEAR_SAMPLINGMODE);
    this.dashcamMat = glowMaterial(scene, "cabinDashcamMat", this.dashcam);
    this._blank(this.dashcam);
    this.recording = 0; // seconds the dashcam has been recording
    // Soft lights along the dash and doors, glowing at night (lit kinds only).
    this.ambientMat = glowMaterial(scene, "cabinAmbientMat", null);
    this.ambientMat.albedoColor.set(0, 0, 0);
    this.ambientLevel = -1;
    this.dialTimer = 0;
    this.screenTimer = 0;
    this.glow = -1;
  }

  // Blank to start with: a picture that was never drawn never counts as
  // ready, and the game waits for everything to be ready before it starts.
  _blank(t) {
    const c = t.getContext();
    c.fillStyle = "#020304";
    c.fillRect(0, 0, t.getSize().width, t.getSize().height);
    t.update();
  }

  // The sat nav's picture, the size and shape of this vehicle's screen (a
  // new one only when that changes). Old-style blocky screens aren't smoothed.
  _makeScreen() {
    const d = this.design;
    const size = this.screen?.getSize();
    if (size && size.width === d.w && size.height === d.h && this.screenPixels === !!d.pixels) return;
    this.screen?.dispose();
    const mode = d.pixels ? Texture.NEAREST_SAMPLINGMODE : Texture.BILINEAR_SAMPLINGMODE;
    this.screen = new DynamicTexture("cabinScreen", { width: d.w, height: d.h }, this.scene, false, mode);
    this.screenPixels = !!d.pixels;
    this._blank(this.screen);
    this.screenMat.albedoTexture = this.screen;
  }

  // Use this vehicle (`entry`: its garage entry, which picks its sat nav).
  // Call it before the old one is disposed: the kit hangs off the vehicle's
  // body, and goes with it otherwise.
  setCar(car, entry = null) {
    this.design = satnavDesign(entry);
    this.style = cabinStyle(entry, this.design.accent);
    this._makeScreen();
    this.odometer = 0;
    this.screenTimer = 0;
    if (this.car && this.car !== car) this._glass(this.car, true);
    // (Children before parents: the wheel hangs off its pivot.)
    for (let i = this.parts.length - 1; i >= 0; i--) if (!this.parts[i].isDisposed()) this.parts[i].dispose();
    this.parts = [];
    this.spin = null;
    this.rearMesh = null;
    this.rearOn = false;
    this.car = car;
    this.root.parent = car.body;
    this.hands.detach();
    if (car.cockpit) this._build(car.cockpit);
    else if (car.eye) this._addOnScreen(car.eye);
    this._holdWheel(car);
    this.shownDials.speed = -1;
    this.shownDials.top = 0;
    this.controlsLit = null;
    this.ambientLevel = -1;
    this.recording = 0;
    this._apply();
  }

  // The concept car has an inside of its own, but no screen for the map: one
  // is put on top of its dash, beside the dials. (Drawn with the car, not
  // after the world as the kit is, so the hands pass in front of it.)
  _addOnScreen(eye) {
    const E = [eye.x, eye.y, eye.z];
    const ws = 0.17;
    const hs = ws / this.design.aspect;
    const S = add(E, ADD_ON);
    const nS = normalize(sub(E, S));
    this._panel("cabinScreen", S, nS, ws, hs, this.screenMat).renderingGroupId = 0;
    this.rearAt = { S, nS, ws, hs, group: 0 };
    const kit = new Kit(E);
    kit.box(add(S, scale(nS, -0.012)), scale(rightOf(nS), ws / 2 + 0.008), scale(upOf(nS), hs / 2 + 0.008), scale(nS, 0.011), VENT);
    const m = kit.toMesh("cabinAddOn", this.scene);
    m.material = this.trimMat;
    this._own(m).renderingGroupId = 0;
  }

  // Put the driver's hands on this vehicle's wheel: the kit's, or the
  // concept car's own (measured from its rim).
  _holdWheel(car) {
    if (car.cockpit && this.spin) {
      this.hands.attach({ node: this.spin, centre: Vector3.Zero(), axis: new Vector3(0, 1, 0), top: new Vector3(0, 0, 1), R: this.wheelR, rt: this.wheelTube, body: car.body, eye: car.cockpit.eye, group: 1 });
      return;
    }
    const pivot = car.steeringPivot;
    const rim = pivot?.getChildMeshes(true).find((m) => /steering/i.test(m.name));
    if (!rim || !car.steeringAxis) return;
    const axis = car.steeringAxis.clone();
    if (Vector3.Dot(axis, car.eye.subtract(pivot.position)) < 0) axis.scaleInPlace(-1);
    // The rim: the furthest points from the column, and how far along it they sit.
    const P = rim.getVerticesData(VertexBuffer.PositionKind);
    const M = rim.computeWorldMatrix(true).multiply(Matrix.Invert(pivot.computeWorldMatrix(true)));
    const pts = [];
    const rimPoints = [];
    let far = 0;
    for (let i = 0; i < P.length; i += 3) {
      const p = Vector3.TransformCoordinates(new Vector3(P[i], P[i + 1], P[i + 2]), M);
      const along = Vector3.Dot(p, axis);
      const off = p.subtract(axis.scale(along)).length();
      pts.push([along, off]);
      rimPoints.push(p);
      far = Math.max(far, off);
    }
    const outer = pts.filter(([, off]) => off > far * 0.85);
    const along = outer.reduce((s, [a]) => s + a, 0) / outer.length;
    const rt = 0.016;
    // (It isn't round: the hands hold it where it really is.)
    this.hands.attach({ node: pivot, centre: axis.scale(along), axis, top: new Vector3(0, 1, 0), R: far - rt, rt, rimPoints, body: car.body, eye: car.eye, group: 0 });
  }

  // Whether the kit is on screen now (the concept car has its own cabin).
  get kitShown() {
    return this.shown && !!this.car?.cockpit;
  }

  // Only from the driver's seat; everywhere else the kit is hidden and the
  // windows are back.
  setShown(on) {
    if (on === this.shown) return;
    this.shown = on;
    this._apply();
  }

  _apply() {
    const kit = this.shown && !!this.car?.cockpit;
    this.root.setEnabled(this.shown && this.parts.length > 0); // (the kit, or just the screen)
    this.hands.setShown(this.shown);
    if (this.car) this._glass(this.car, !kit);
  }

  // The tinted windows darken the whole view from inside, so they go while
  // you sit there (the downloaded vehicles only; the concept car keeps its own).
  // A real car's own inside goes too: the kit is its cockpit, as in every
  // other vehicle (the two together would clash).
  // (Some models make the glass roof out of the headlights' material, which
  // glows at night: any "headlight" above the driver's eyes goes too.)
  _glass(car, visible) {
    if (!car.cockpit) return;
    const eyeY = car.cockpit.eye.y;
    for (const m of car.meshes) {
      if (/^car_(Glass|Interior)/.test(m.name)) m.isVisible = visible;
      else if (/^car_Headlight/.test(m.name) && m.getBoundingInfo().boundingBox.maximum.y > eyeY + 0.1) m.isVisible = visible;
    }
  }

  // Every frame while shown.
  update(dt) {
    const dusk = lerp(1, 0.15, smoothstep(0.1, 0.9, this.daynight.night));
    // The same turn as the on-screen wheel (160 degrees each way). (First, so
    // the forearms, which follow the hands, are where the wheel is now.)
    if (this.car?.cockpit && this.spin) this.spin.rotation.y = this.vehicle.steerInput * 2.8;
    this.hands.update(dusk);
    // The bright look's glow on the concept car's own inside fades at night too.
    const d = Math.round(dusk * 20) / 20;
    if (d !== this.insideGlow && this.car) {
      this.insideGlow = d;
      for (const m of this.car.materials) if (m.dayEmissive) m.emissiveColor.copyFrom(m.dayEmissive).scaleInPlace(d);
    }
    if (!this.parts.length) return;
    const kit = !!this.car.cockpit;
    const v = this.vehicle;
    const lights = smoothstep(0.2, 0.55, this.daynight.night);
    const light = Math.round(lerp(1, 0.12, smoothstep(0.1, 0.9, this.daynight.night)) * 50) / 50;
    if (light !== this.light) {
      this.light = light;
      this.trimMat.albedoColor.set(light, light, light);
    }
    // Dimmer at night (the picture is brightened then), so it doesn't glare.
    const glow = Math.round(lerp(0.95, 0.5, lights) * 50) / 50;
    if (glow !== this.glow) {
      this.glow = glow;
      this.clusterMat.albedoColor.set(glow, glow, glow);
      this.screenMat.albedoColor.set(glow * 0.9, glow * 0.9, glow * 0.9);
      this.controlsMat.albedoColor.set(glow * 0.85, glow * 0.85, glow * 0.85);
      this.dashcamMat.albedoColor.set(glow * 0.8, glow * 0.8, glow * 0.8);
    }
    // The night lights: a faint coloured line by day, glowing after dark.
    const amb = Math.round(lerp(0.18, 1, lights) * 50) / 50;
    if (kit && amb !== this.ambientLevel) {
      this.ambientLevel = amb;
      this.ambientMat.albedoColor.set(amb, amb, amb);
    }
    // The heater controls' buttons light up with the headlights.
    const backlit = lights > 0.3;
    if (kit && backlit !== this.controlsLit) {
      this.controlsLit = backlit;
      drawControls(this.controls.getContext(), this.style, { lit: backlit });
      this.controls.update();
    }
    this.recording += dt;
    this.odometer += Math.abs(v.forwardSpeed) * dt;
    this.dialTimer -= dt;
    if (kit && this.dialTimer <= 0) this._dials(lights > 0.3);
    // (Into reverse, or out of it: the screen changes at once.)
    const rear = !!this.rear?.on;
    if (rear !== this.rearOn) this._showRear(rear);
    this.screenTimer -= dt;
    if (this.screenTimer <= 0) {
      this.screenTimer = rear ? 0.12 : 0.25;
      this._screen();
      if (kit) this._dashcamScreen();
    }
  }

  // ---------- Building ----------

  _own(mesh, parent = this.root) {
    mesh.parent = parent;
    mesh.isPickable = false;
    // Drawn after the world, in front of everything (see the constructor), so
    // the vehicle's own (black) inside never shows through.
    mesh.renderingGroupId = 1;
    this.parts.push(mesh);
    return mesh;
  }

  // A flat panel facing direction n (for the dials, screen and mirror glass),
  // with colours for its corners if given (bottom left, then anticlockwise).
  _panel(name, c, n, w, h, material, colours = null) {
    const r = rightOf(n);
    const u = upOf(n);
    const g = new GeometryBuilder();
    const p = (sx, sy) => add(add(c, scale(r, (sx * w) / 2)), scale(u, (sy * h) / 2));
    g.addQuad(p(-1, -1), p(1, -1), p(1, 1), p(-1, 1), n, [0, 0], [1, 0], [1, 1], [0, 1]);
    const mesh = g.toMesh(name, this.scene);
    if (colours) mesh.setVerticesData(VertexBuffer.ColorKind, colours.flatMap((k) => [k[0], k[1], k[2], 1]));
    mesh.material = material;
    return this._own(mesh);
  }

  _build(f) {
    const P = SHAPES[f.shape];
    const E = [f.eye.x, f.eye.y, f.eye.z];
    const [ex, ey, ez] = E;
    const B = f.base;
    const T = f.top;
    // Height of a point d metres ahead that sits `deg` degrees below eye level.
    const yAt = (d, deg) => ey - d * tanD(deg);
    const kit = new Kit(E);
    const St = this.style;
    const DASH = St.dash;
    const TRIM = St.trim;
    // The night lights go in a mesh of their own (glowing, not shaded).
    const glow = St.ambient ? new Kit(E, true) : null;

    // Side walls: the doors' inside faces, where the sills were measured.
    const wall = (s) => {
      const p = (s < 0 ? f.sills.left : f.sills.right).find(Boolean);
      return p ? p.x - s * 0.015 : s * (f.hw - 0.1);
    };
    const xL = wall(-1);
    const xR = wall(1);
    const across = xs(xL, xR, 7);
    const along = (rows, x0, x1, n, colour) => kit.sheet(rows.map(([y, z]) => xs(x0, x1, n).map((x) => [x, y, z])), colour);

    // Dashboard. Its front edge meets the windscreen where the glass starts (it
    // hides the body's own black inside below that), but no higher than 14.5
    // degrees below eye level, so the road stays clear.
    const aF = Math.min(f.aB, 14.5);
    let fy = B.y;
    let fz = B.z;
    if (aF < f.aB - 0.01) {
      const t = tanD(aF);
      const dz = T.z - B.z;
      const s = clamp((ey - B.y - t * (B.z - ez)) / (T.y - B.y + t * dz), 0, 1);
      fy = B.y + s * (T.y - B.y);
      fz = B.z + s * dz;
    }
    fz += 0.02;
    const dL = Math.min(P.lip, fz - ez - 0.12);
    const aL = aF + 2.5;
    const yL = yAt(dL, aL);
    const zL = ez + dL;
    // (Its top in the dash colour, its face below the lip in the lower one.)
    along([[fy, fz], [lerp(fy, yL, 0.55) + 0.01, lerp(fz, zL, 0.55)], [yL + 0.004, zL + 0.025], [yL - 0.012, zL]], xL, xR, 7, DASH);
    along([[yL - 0.012, zL], [yL - 0.04, zL + 0.006], [yL - 0.42, zL + 0.09]], xL, xR, 7, St.lower);
    // How far ahead the dash's face is at height y (it slopes away lower down).
    const faceZ = (y) => zL + 0.006 + clamp((yL - 0.04 - y) / 0.38, 0, 1) * 0.084;

    // Instrument cluster under a hood, in front of the driver.
    const W = P.clusterW;
    const Hc = W / 2;
    const dC = dL - 0.035;
    const aCt = aL + 1.6;
    const C = [ex, yAt(dC, aCt + atanD(Hc / 2, dC)), ez + dC];
    const nC = normalize(sub(E, C));
    this._panel("cabinCluster", C, nC, W, Hc, this.clusterMat);
    kit.box(add(C, scale(nC, -0.006)), scale(rightOf(nC), W / 2 + 0.012), scale(upOf(nC), Hc / 2 + 0.012), scale(nC, 0.004), VENT);
    const topY = yAt(dC, aCt);
    const hx = [ex - W / 2 - 0.035, ex + W / 2 + 0.035];
    along([[topY + 0.028, C[2] + 0.04], [topY + 0.034, C[2] - 0.01], [topY + 0.022, C[2] - 0.055], [topY + 0.006, C[2] - 0.05]], hx[0], hx[1], 5, DASH);
    const bot = C[1] - Hc / 2 - 0.015;
    for (const x of hx) kit.quad([x, topY + 0.022, C[2] - 0.055], [x, topY + 0.028, C[2] + 0.04], [x, bot, C[2] + 0.04], [x, bot, C[2] - 0.035], DASH);

    // Steering wheel: its rim top just meets the dash line.
    const R = P.wheelR * St.wheel.size;
    const col = P.column * DEG;
    const dW = Math.min(P.wheelD, dC - 0.1);
    const yW = ey - tanD(aF - 0.5) * (dW + R * Math.sin(col)) - R * Math.cos(col);
    this._wheel([ex, yW, ez + dW], R, col);

    // Centre screen (the map), standing on top of the dash like the floating
    // screens in modern cars. (Lower down, in the dash face, it would sit
    // behind the on-screen pedals on a touch screen.)
    const ws = P.screenW * this.design.scale;
    const hs = ws / this.design.aspect;
    const sX = Math.min(0, hx[1] + 0.03 + ws / 2);
    const zS = zL + 0.06;
    const dashTop = yL + (fy - yL) * clamp((zS - zL) / Math.max(fz - zL, 0.01), 0, 1);
    const sBot = dashTop + 0.025;
    const S = [sX, sBot + hs / 2, zS];
    const nS = normalize(sub(E, S));
    this._panel("cabinScreen", S, nS, ws, hs, this.screenMat);
    this.rearAt = { S, nS, ws, hs };
    kit.box(add(S, scale(nS, -0.012)), scale(rightOf(nS), ws / 2 + 0.012), scale(upOf(nS), hs / 2 + 0.012), scale(nS, 0.011), VENT);
    // Its stand, down to the dash.
    kit.box([sX, (dashTop + sBot) / 2, zS + 0.03], [0.03, 0, 0], [0, (sBot - dashTop) / 2 + 0.01, 0], [0, 0, 0.012], VENT);

    // Air vents: in the dash face below either side of the screen, and at each
    // end of the dash. (sY is the middle of that band; the console starts below.)
    const sY = yL - 0.05 - hs / 2;
    const vent = (x, y, w, h) => {
      const zt = faceZ(y + h / 2) - 0.004;
      const zb = faceZ(y - h / 2) - 0.004;
      kit.quad([x - w / 2, y - h / 2, zb], [x + w / 2, y - h / 2, zb], [x + w / 2, y + h / 2, zt], [x - w / 2, y + h / 2, zt], VENT);
      for (let i = 1; i <= 3; i++) {
        const sy = y - h / 2 + (h * i) / 4;
        const sz = lerp(zb, zt, i / 4) - 0.004;
        kit.quad([x - w / 2 + 0.005, sy - 0.003, sz + 0.002], [x + w / 2 - 0.005, sy - 0.003, sz + 0.002], [x + w / 2 - 0.005, sy + 0.003, sz - 0.002], [x - w / 2 + 0.005, sy + 0.003, sz - 0.002], SLAT);
      }
    };
    for (const sx of [-1, 1]) {
      const x = sX + sx * (ws / 2 + 0.05);
      if (x - 0.035 > hx[1] || x + 0.035 < hx[0]) vent(x, sY + hs * 0.15, 0.06, 0.045);
    }
    vent(xL + 0.1, yL - 0.075, 0.085, 0.055);
    vent(xR - 0.1, yL - 0.075, 0.085, 0.055);

    // Across the dash face either side of the dials: what runs across it
    // (left and right of the cluster's hood). `band(y0, y1, z-lift, paint)`
    // lays thin quads; paint(x0, x1, row) gives each piece's colour.
    const gaps = [[xL + 0.02, hx[0] - 0.008], [hx[1] + 0.008, xR - 0.02]];
    const band = (on, y0, y1, lift, cell, paint) => {
      for (const [a, b] of gaps) {
        if (b - a < 0.02) continue;
        const n = Math.max(1, Math.round((b - a) / cell));
        const rows = cell < 0.02 ? Math.max(1, Math.round((y1 - y0) / cell)) : 1;
        for (let i = 0; i < n; i++) {
          const x0 = a + ((b - a) * i) / n;
          const x1 = a + ((b - a) * (i + 1)) / n;
          for (let r = 0; r < rows; r++) {
            const ya = y0 + ((y1 - y0) * r) / rows;
            const yb = y0 + ((y1 - y0) * (r + 1)) / rows;
            const za = faceZ(ya) - lift;
            const zb = faceZ(yb) - lift;
            on.quad([x0, ya, za], [x1, ya, za], [x1, yb, zb], [x0, yb, zb], paint(x0, i, r));
          }
        }
      }
    };
    // The trim strip: brushed metal, carbon weave, wood grain or plain.
    const strip = St.strip;
    const sY0 = yL - 0.137;
    const sY1 = yL - 0.115;
    if (strip.kind === "carbon") band(kit, sY0, sY1, 0.004, 0.011, (x, i, r) => shade(strip.colour, (i + r) % 2 ? 1.5 : 0.8));
    else if (strip.kind === "wood") band(kit, sY0, sY1, 0.004, 0.03, (x) => shade(strip.colour, 0.85 + 0.3 * Math.abs(Math.sin(x * 37 + Math.sin(x * 11) * 2))));
    else band(kit, sY0, sY1, 0.004, 0.2, () => strip.colour);
    // (A thin bright edge along the top of a metal or wood strip.)
    if (strip.kind !== "plain") band(kit, sY1, sY1 + 0.0025, 0.0045, 0.2, () => shade(strip.colour, strip.kind === "metal" ? 1.8 : 1.4));
    // Stitching along the dash top, in the car's colour or cream.
    if (St.stitch) {
      for (const [a, b] of gaps) {
        for (let x = a; x + 0.01 < b; x += 0.018) {
          const y = yL + 0.0065;
          const z = zL + 0.03;
          kit.quad([x, y, z - 0.0016], [x + 0.01, y, z - 0.0016], [x + 0.01, y + 0.0012, z + 0.0016], [x, y + 0.0012, z + 0.0016], St.stitch);
        }
      }
    }
    // The night light: a line just under the dash's lip.
    if (glow) band(glow, yL - 0.047, yL - 0.0435, 0.007, 0.2, () => St.ambient);

    // Heater controls under the screen, between its vents: a panel (drawn by
    // cabinScreens.js: temperatures, buttons, the hazard button) with a knob
    // at each end. (An all-glass panel in an electric car has no knobs.)
    {
      const ph = Math.min(0.048, (ws + 0.01) / 4);
      const pw = ph * 4;
      const py = sY + hs * 0.15;
      const P0 = [sX, py, faceZ(py) - 0.006];
      const nP = normalize(sub(E, P0));
      this._panel("cabinControls", P0, nP, pw, ph, this.controlsMat);
      kit.box(add(P0, scale(nP, -0.004)), scale(rightOf(nP), pw / 2 + 0.006), scale(upOf(nP), ph / 2 + 0.006), scale(nP, 0.003), shade(DASH, 0.7));
      if (St.controls !== "touch") {
        const kr = ph * (St.controls === "chunky" ? 0.4 : 0.32);
        for (const sx of [-1, 1]) {
          // (Where the picture leaves room: 48 px in from each end of 384.)
          const K = add(add(P0, scale(rightOf(nP), sx * pw * (0.5 - 48 / 384))), scale(nP, 0.001));
          kit.cyl(K, nP, kr * 1.18, 0.004, 20, St.knobRing, St.knobRing);
          kit.cyl(K, nP, kr, St.controls === "chunky" ? 0.018 : 0.013, 20, shade(St.knob, 0.8), shade(St.knob, 1.4));
          // The pointer mark on the knob's face.
          const tip = add(K, add(scale(nP, (St.controls === "chunky" ? 0.018 : 0.013) + 0.0008), scale(upOf(nP), kr * 0.55)));
          kit.box(tip, scale(rightOf(nP), 0.0015), scale(upOf(nP), kr * 0.3), scale(nP, 0.0005), [0.7, 0.7, 0.7]);
        }
      }
    }

    // Start button (or, in an old car, the key in its lock), on the trim
    // strip just right of the dials.
    {
      const bx = hx[1] + 0.035;
      const by = yL - 0.126;
      const B0 = [bx, by, faceZ(by) - 0.006];
      const nB = normalize(sub(E, B0));
      if (St.kind === "classic") {
        kit.cyl(B0, nB, 0.014, 0.006, 16, [0.45, 0.45, 0.47], [0.6, 0.6, 0.62]);
        kit.box(add(B0, scale(nB, 0.0075)), scale(rightOf(nB), 0.0018), scale(upOf(nB), 0.007), scale(nB, 0.001), [0.01, 0.01, 0.01]);
        // The key, hanging out of it.
        kit.box(add(B0, scale(nB, 0.018)), scale(rightOf(nB), 0.009), scale(upOf(nB), 0.003), scale(nB, 0.011), [0.5, 0.5, 0.52]);
      } else {
        kit.cyl(B0, nB, 0.018, 0.005, 20, St.knobRing, St.knobRing);
        kit.cyl(B0, nB, 0.0145, 0.011, 20, shade(St.knob, 0.7), shade(St.knob, 1.2));
        // A glowing ring round its face.
        if (glow) glow.cyl(add(B0, scale(nB, 0.0112)), nB, 0.0115, 0.0003, 20, St.ambient, St.ambient);
      }
    }

    // Centre console, from below the screen back between the seats.
    if (P.console) {
      const cw = P.console;
      const y0 = sY - hs / 2 - 0.035;
      const prof = [[y0, faceZ(y0) - 0.01], [ey - 0.52, ez + 0.32], [ey - 0.54, ez - 0.15]];
      along(prof, -cw, cw, 2, TRIM);
      for (const sx of [-cw, cw]) {
        const [a, b, c] = prof;
        kit.quad([sx, a[0], a[1]], [sx, b[0], b[1]], [sx, ey - 0.9, b[1]], [sx, ey - 0.9, a[1] + 0.05], shade(TRIM, 0.8));
        kit.quad([sx, b[0], b[1]], [sx, c[0], c[1]], [sx, ey - 0.9, c[1]], [sx, ey - 0.9, b[1]], shade(TRIM, 0.8));
      }
    }

    // A-pillars (and a split windscreen's middle pillar), on the measured edges
    // of the glass, from the dash up into the roof lining.
    const yBot = fy - 0.03;
    const yTop = T.y + 0.05;
    const P3 = (p) => [p.x, p.y, p.z];
    const pillar = (pl, s) => {
      // Along the line through the two measured points (not too far beyond them).
      const lerpY = (a, b, y) => {
        if (Math.abs(b[1] - a[1]) < 0.06) return [a[0], y, a[2]];
        const p = add(a, scale(sub(b, a), clamp((y - a[1]) / (b[1] - a[1]), -0.6, 1.6)));
        return [p[0], y, p[2]];
      };
      const outer = (edge) => (edge.outer ? P3(edge.outer) : add(P3(edge.inner), [s * 0.07, 0, -0.02]));
      const iB = lerpY(P3(pl.low.inner), P3(pl.high.inner), yBot);
      const iT = lerpY(P3(pl.low.inner), P3(pl.high.inner), yTop);
      const oB = lerpY(outer(pl.low), outer(pl.high), yBot);
      const oT = lerpY(outer(pl.low), outer(pl.high), yTop);
      kit.quad(iB, oB, oT, iT, LINING);
      const toward = (p) => add(p, scale(normalize(sub(E, p)), 0.03));
      kit.quad(iB, iT, toward(iT), toward(iB), shade(LINING, 0.65));
    };
    // (None where the model has none: a bus's glass wraps round the corner.)
    if (f.pillars.left) pillar(f.pillars.left, -1);
    if (f.pillars.right) pillar(f.pillars.right, 1);
    if (f.pillars.centre) pillar(f.pillars.centre, 1);

    // Roof lining along the top of the windscreen, and the sun visors folded
    // up flat against it (only their front edges show). None with the top down.
    const roofY = Math.max(f.roof - 0.02, T.y + 0.03);
    const backZ = Math.min(ez + 0.05, T.z - 0.1);
    const lining = [[T.y - 0.014, T.z - 0.012], [T.y + 0.006, T.z - 0.045], [roofY, backZ]];
    if (!f.open) kit.sheet(lining.map(([y, z]) => across.map((x) => [x, y, z])), LINING);
    const [, l1, l2] = lining;
    const run = normalize([0, l2[0] - l1[0], l2[1] - l1[1]]);
    if (run[2] < -0.3 && !f.open) {
      const v0 = [0, l1[0] - 0.014, l1[1] - 0.012];
      const half = scale(run, 0.085);
      for (const vx of [ex, -ex]) {
        kit.box(add([vx, v0[1], v0[2]], half), [P.visorW / 2, 0, 0], scale([0, -run[2], run[1]], 0.01), half, shade(LINING, 1.2));
      }
    }

    // Rear-view mirror on a stem, hung off the top of the windscreen (a little
    // toward the driver, so it's in view).
    const mw = P.mirrorW;
    const mh = mw * 0.3;
    const glassZ = (y) => B.z + ((y - B.y) / Math.max(T.y - B.y, 0.01)) * (T.z - B.z);
    const my = Math.max(T.y - 0.03 - mh / 2 - clamp((T.y - ey) * 0.3, 0, 0.06), ey + 0.03 + mh / 2);
    const M = [ex * 0.3, my, Math.max(glassZ(my) - 0.05, ez + 0.3)];
    const nM = normalize(sub(E, M));
    kit.box(add(M, scale(nM, -0.012)), scale(rightOf(nM), mw / 2 + 0.008), scale(upOf(nM), mh / 2 + 0.008), scale(nM, 0.014), DASH);
    const s0 = [M[0], my + mh / 2, M[2] + 0.01];
    const s1 = [M[0], T.y + 0.01, glassZ(T.y) - 0.02];
    kit.box(scale(add(s0, s1), 0.5), [0.008, 0, 0], scale(sub(s1, s0), 0.5), scale(normalize(cross([1, 0, 0], sub(s1, s0))), 0.008), DASH);
    // Dark glass, catching a little sky at the top.
    const glass = [[0.025, 0.028, 0.032], [0.04, 0.045, 0.05], [0.13, 0.14, 0.16], [0.06, 0.066, 0.075]];
    this._panel("cabinMirror", add(M, scale(nM, 0.003)), nM, mw, mh, this.trimMat, glass);

    // Door tops: a rubber seal at the glass, a strip in the body colour, then
    // the door's trim going down.
    const paint = f.paint ?? [0.08, 0.08, 0.09];
    for (const s of [-1, 1]) {
      const [a, b] = s < 0 ? f.sills.left : f.sills.right;
      const p0 = a ?? b;
      if (!p0) continue;
      const p1 = b ?? a;
      const sillAt = (z) => {
        if (Math.abs(p1.z - p0.z) < 0.05) return [p0.x, p0.y];
        const t = clamp((z - p0.z) / (p1.z - p0.z), -0.6, 1.6);
        return [lerp(p0.x, p1.x, t), lerp(p0.y, p1.y, t)];
      };
      const zs = [fz - 0.04, lerp(fz, ez, 0.5), ez, ez - 1.0];
      const strip = (pts, colour) =>
        kit.sheet(
          zs.map((z) => {
            const [sx, sy] = sillAt(z);
            return pts.map(([dx, dy]) => [sx - s * dx, sy + dy, z]);
          }),
          colour,
        );
      strip([[0.002, 0.014], [0.02, 0.007]], SEAL);
      strip([[0.02, 0.007], [0.05, 0.004], [0.078, -0.005]], paint);
      strip([[0.078, -0.005], [0.092, -0.02], [0.1, -0.06], [0.1, -0.42]], TRIM);
      // The night light along the door, under its top.
      if (glow)
        glow.sheet(
          zs.map((z) => {
            const [sx, sy] = sillAt(z);
            return [[0.1005, -0.064], [0.1005, -0.068]].map(([dx, dy]) => [sx - s * dx, sy + dy, z]);
          }),
          St.ambient,
        );
    }

    // The dashcam: stuck to the windscreen just under the mirror (toward the
    // driver's side, where it's in view), its little screen turned to the
    // driver. Three shapes (cabinScreens.js draws a different picture on each).
    {
      const cam = St.dashcam;
      const dims = cam === "box" ? [0.032, 0.03, 0.018, 0.05, 0.038] : cam === "round" ? [0.028, 0.028, 0.014, 0.04, 0.04] : [0.042, 0.024, 0.012, 0.066, 0.038];
      const [bw, bh, bd, sw, sh] = dims;
      const cy = Math.max(my - mh / 2 - bh - 0.014, ey + 0.02);
      const D0 = [M[0] - mw / 2 + bw, cy, Math.max(glassZ(cy) - 0.035, M[2] + 0.02)];
      const nD = normalize(sub(E, D0));
      const r = rightOf(nD);
      const u = upOf(nD);
      if (cam === "round") kit.cyl(add(D0, scale(nD, -bd)), nD, bw, bd * 2, 24, shade(DASH, 0.6), shade(DASH, 0.6));
      else kit.box(D0, scale(r, bw), scale(u, bh), scale(nD, bd), shade(DASH, 0.6));
      // Its mount, up to the glass.
      const g0 = add(D0, scale(u, bh * 0.6));
      const g1 = [D0[0], cy + bh + 0.02, glassZ(cy + bh + 0.02) - 0.004];
      kit.box(scale(add(g0, g1), 0.5), [0.007, 0, 0], scale(sub(g1, g0), 0.5), scale(normalize(cross([1, 0, 0], sub(g1, g0))), 0.007), shade(DASH, 0.6));
      this._panel("cabinDashcam", add(D0, scale(nD, bd + 0.0008)), nD, sw, sh, this.dashcamMat);
      this.dashcamShape = cam;
    }

    const mesh = kit.toMesh("cabinTrim", this.scene);
    mesh.material = this.trimMat;
    this._own(mesh);
    if (glow && glow.positions.length) {
      const lights = glow.toMesh("cabinAmbient", this.scene);
      lights.material = this.ambientMat;
      this._own(lights);
    }
  }

  // Rim, hub and three spokes, on a pivot tilted like a steering column. It
  // spins about the column; the pale mark shows the top.
  _wheel(pos, R, col) {
    const scene = this.scene;
    const pieces = [];
    // (Shaded for the column's tilt, as the rest of the kit.)
    const ca = Math.cos(col - Math.PI / 2);
    const sa = Math.sin(col - Math.PI / 2);
    const piece = (mesh, colour) => {
      const n = mesh.getTotalVertices();
      const nrm = mesh.getVerticesData(VertexBuffer.NormalKind);
      const c = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) {
        const [x, y, z] = [nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]];
        const k = lit([x, y * ca - z * sa, y * sa + z * ca]);
        c.set([colour[0] * k, colour[1] * k, colour[2] * k, 1], i * 4);
      }
      mesh.setVerticesData(VertexBuffer.ColorKind, c);
      pieces.push(mesh);
      return mesh;
    };
    // (This vehicle's kind of wheel: cabinStyle.js.)
    const W = this.style.wheel;
    const thin = W.thick < 0.025;
    this.wheelR = R;
    this.wheelTube = W.thick / 2;
    piece(MeshBuilder.CreateTorus("cabinRim", { diameter: 2 * R, thickness: W.thick, tessellation: 36 }, scene), W.rim);
    piece(MeshBuilder.CreateCylinder("cabinHub", { diameter: R * (W.spokes === 4 ? 0.7 : 0.6), height: 0.05, tessellation: 20 }, scene), W.spokes === 2 ? W.spoke : W.rim).position.y = -0.02;
    const len = R * 0.74;
    const sw = thin ? 0.014 : 0.05; // (an old car's spokes are thin chrome rods)
    for (const sx of [-1, 1]) {
      const b = piece(MeshBuilder.CreateBox("cabinSpoke", { width: len, height: 0.014, depth: sw }, scene), W.spoke);
      b.position.set(sx * (R * 0.27 + len / 2), -0.01, 0);
      // A four-spoke wheel: two more, angled down.
      if (W.spokes === 4) {
        const d = piece(MeshBuilder.CreateBox("cabinSpoke", { width: len, height: 0.014, depth: 0.04 }, scene), W.spoke);
        d.rotation.y = sx * -0.9;
        d.position.set(sx * (R * 0.27 + len / 2) * 0.62, -0.01, -(R * 0.27 + len / 2) * 0.78);
      }
    }
    if (W.spokes === 3) piece(MeshBuilder.CreateBox("cabinSpoke", { width: sw, height: 0.014, depth: len }, scene), W.spoke).position.set(0, -0.01, -(R * 0.27 + len / 2));
    // The mark at the top (a sports car's stripe in its own colour).
    piece(MeshBuilder.CreateBox("cabinMark", { width: 0.022, height: W.thick + 0.004, depth: W.thick + 0.004 }, scene), W.mark).position.z = R;
    const wheel = Mesh.MergeMeshes(pieces, true, true);
    wheel.name = "cabinWheel";
    wheel.material = this.trimMat;
    const pivot = new TransformNode("cabinWheelPivot", scene);
    pivot.position.set(pos[0], pos[1], pos[2]);
    // Local +y is the column, pointing back up at the driver; +z is 12 o'clock.
    pivot.rotation.x = col - Math.PI / 2;
    this._own(pivot);
    this.spin = new TransformNode("cabinWheelSpin", scene);
    this._own(this.spin, pivot);
    this._own(wheel, this.spin);
  }

  // ---------- The dials ----------

  _dials(lights) {
    const v = this.vehicle;
    const f = this.fuel;
    const mph = this.settings.units === "mph";
    const electric = !!f.electric;
    // (Rounded the same way as the speed and fuel on the screen's corner.)
    const speed = Math.round(Math.abs(v.forwardSpeed) * (mph ? 2.23694 : 3.6));
    const rev = electric ? Math.round(clamp(v.throttle, 0, 1) * 50) * 2 : Math.round(v.rpm / 50) * 50;
    const fuel = Math.round(f.level * 100);
    const gear = v.forwardSpeed < -0.3 ? 0 : electric ? 1 : v.gear;
    // (The indicators' green arrows: 8 left, 16 right, while they flash on.)
    const ind = this.indicators;
    const arrow = ind?.side && ind.lit ? (ind.side === "left" ? 8 : 16) : 0;
    const warn = (f.level <= 0.2 ? 1 : 0) | (this.damage.damage > 0.4 ? 2 : 0) | (lights ? 4 : 0) | arrow;
    const top = this._dialTop(mph);
    const d = this.shownDials;
    const kind = this.style.dials;
    // (Only a digital display shows the clock.)
    const clock = kind === "digital" ? this.daynight.clock : "";
    const sameFace = d.mph === mph && d.electric === electric && d.top === top && d.redline === v.redline && d.style === kind;
    if (sameFace && d.speed === speed && d.rev === rev && d.fuel === fuel && d.gear === gear && d.warn === warn && d.clock === clock) return;
    d.clock = clock;
    if (!sameFace) {
      d.mph = mph;
      d.electric = electric;
      d.top = top;
      d.redline = v.redline;
      d.style = kind;
      this._drawFace(mph, electric, top);
    }
    d.speed = speed;
    d.rev = rev;
    d.fuel = fuel;
    d.gear = gear;
    d.warn = warn;
    // At most 15 redraws a second.
    this.dialTimer = 1 / 15;
    this._drawDials(mph, electric, top);
  }

  // The speedometer's top mark: a little over what this vehicle can reach.
  _dialTop(mph) {
    const v = this.vehicle;
    const geared = (v.redline / (v.gears[v.gears.length - 1] * 3.4 * 9.549)) * v.wheelRadius;
    const top = Math.min(geared, Math.cbrt(v.power / v.drag)) * (mph ? 2.23694 : 3.6) * 1.1;
    const step = top > 200 ? 40 : 20;
    return Math.max(step * 4, Math.ceil(top / step) * step);
  }

  _revTop() {
    return Math.ceil(this.vehicle.redline / 1000 + 0.5) * 1000;
  }

  // The dials' fixed parts, drawn once into this.face. Four kinds (the
  // style's `dials`): two round dials ("round", or "big" with larger numbers),
  // a sports car's one big rev counter with the speed in figures ("sport"), a
  // screen ("digital"), or an old car's cream dials in chrome rims ("classic").
  _drawFace(mph, electric, top) {
    const c = this.face.getContext("2d");
    c.fillStyle = "#020304";
    c.fillRect(0, 0, 512, 256);
    const kind = this.style.dials;
    if (kind === "sport") return this._faceSport(c, electric);
    if (kind === "digital") return this._faceDigital(c, mph, electric);
    if (kind === "classic") return this._faceClassic(c, mph, electric, top);
    const px = kind === "big" ? 21 : 17;
    // Left: revs (or power for an electric vehicle). Right: speed.
    if (electric) dialFace(c, 108, 132, 100, 100, 20, 10, (n) => n, 101, "POWER %", px);
    else {
      const max = this._revTop();
      dialFace(c, 108, 132, 100, max, 1000, 500, (n) => n / 1000, this.vehicle.redline, "x1000 rpm", px);
    }
    const major = top > 200 ? 40 : 20;
    dialFace(c, 404, 132, 100, top, major, major / 2, (n) => n, top + 1, null, px);
    c.fillStyle = "#7d8a98";
    c.font = `500 14px ${FONT}`;
    c.textAlign = "center";
    c.fillText(mph ? "mph" : "km/h", 404, 222);
    // Middle panel.
    roundRect(c, 214, 18, 84, 220, 12);
    c.fillStyle = "#06080b";
    c.fill();
    c.strokeStyle = "#1c2229";
    c.lineWidth = 2;
    c.stroke();
    c.fillStyle = "#56616d";
    c.font = `600 12px ${FONT}`;
    c.fillText(electric ? "BATTERY" : "FUEL", 256, 176);
  }

  _drawDials(mph, electric, top) {
    const c = this.cluster.getContext();
    const d = this.shownDials;
    c.drawImage(this.face, 0, 0);
    const kind = this.style.dials;
    if (kind === "sport") this._dialsSport(c, mph, electric);
    else if (kind === "digital") this._dialsDigital(c, mph, electric);
    else if (kind === "classic") this._dialsClassic(c, electric, top);
    else this._dialsRound(c, electric, top);
    // The indicator arrows, either side of the warning lights (or in the
    // top corners where those are elsewhere), dark until they flash.
    const [lx, rx, y] = ARROWS[kind] ?? ARROWS.round;
    const off = kind === "digital" ? "#141c26" : "#1a1f25";
    icon(c, lx, y, "left", this.shownDials.warn & 8 ? "#3ddc84" : off);
    icon(c, rx, y, "right", this.shownDials.warn & 16 ? "#3ddc84" : off);
    this.cluster.update();
  }

  _dialsRound(c, electric, top) {
    const d = this.shownDials;
    needle(c, 108, 132, 100, electric ? d.rev / 100 : d.rev / this._revTop());
    needle(c, 404, 132, 100, d.speed / top);
    c.textAlign = "center";
    c.fillStyle = "#eef3f8";
    c.font = `700 30px ${FONT}`;
    c.fillText(String(d.speed), 404, 200);
    // Gear.
    c.font = `700 40px ${FONT}`;
    c.fillText(d.gear === 0 ? "R" : electric ? "D" : `D${d.gear}`, 256, 138);
    // Fuel or battery: ten bars.
    const low = d.fuel <= 20;
    for (let i = 0; i < 10; i++) {
      const on = d.fuel > i * 10 + 2;
      c.fillStyle = !on ? "#151a20" : low ? "#ffb020" : electric ? "#52d0ff" : "#e8edf2";
      c.fillRect(222 + i * 7, 186, 5, 14);
    }
    c.fillStyle = low ? "#ffb020" : "#9aa7b4";
    c.font = `600 15px ${FONT}`;
    c.fillText(`${d.fuel}%`, 256, 222);
    // Warning lights: low fuel/charge, damage, headlights.
    icon(c, 232, 46, "fuel", d.warn & 1 ? "#ffb020" : "#1a1f25");
    icon(c, 256, 46, "warn", d.warn & 2 ? "#ff4433" : "#1a1f25");
    icon(c, 281, 46, "lamp", d.warn & 4 ? "#3ddc84" : "#1a1f25");
  }

  // --- A sports car's: one big rev counter in the middle, the speed in
  // figures inside it, shift lights along the top, fuel left, gear right.
  _faceSport(c, electric) {
    const cx = 256;
    const cy = 138;
    const r = 112;
    const max = electric ? 100 : this._revTop();
    c.beginPath();
    c.arc(cx, cy, r, 0, Math.PI * 2);
    c.fillStyle = "#07090c";
    c.fill();
    c.lineWidth = 3;
    c.strokeStyle = "#232a32";
    c.stroke();
    c.lineCap = "butt";
    c.beginPath();
    c.arc(cx, cy, r - 16, A0, A0 + SWEEP);
    c.lineWidth = 14;
    c.strokeStyle = "#11161c";
    c.stroke();
    if (!electric) {
      c.beginPath();
      c.arc(cx, cy, r - 16, A0 + (SWEEP * this.vehicle.redline) / max, A0 + SWEEP);
      c.strokeStyle = "#4a1210";
      c.stroke();
    }
    c.fillStyle = "#c9d2dc";
    c.strokeStyle = "#c9d2dc";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.font = `700 16px ${FONT}`;
    const major = electric ? 20 : 1000;
    for (let n = 0; n <= max + 0.001; n += major / 2) {
      const a = A0 + (SWEEP * n) / max;
      const big = Math.abs(n / major - Math.round(n / major)) < 0.001;
      c.lineWidth = big ? 3 : 1.5;
      c.beginPath();
      c.moveTo(cx + Math.cos(a) * (r - 26), cy + Math.sin(a) * (r - 26));
      c.lineTo(cx + Math.cos(a) * (r - (big ? 36 : 31)), cy + Math.sin(a) * (r - (big ? 36 : 31)));
      c.stroke();
      if (big) c.fillText(String(electric ? n : n / 1000), cx + Math.cos(a) * (r - 50), cy + Math.sin(a) * (r - 50));
    }
    c.textBaseline = "alphabetic";
    c.fillStyle = "#6c7884";
    c.font = `600 12px ${FONT}`;
    c.fillText(electric ? "POWER %" : "x1000 rpm", cx, cy + 86);
    // Side panels, and the shift lights' sockets.
    for (const x of [18, 384]) {
      roundRect(c, x, 64, 110, 150, 12);
      c.fillStyle = "#06080b";
      c.fill();
      c.strokeStyle = "#1c2229";
      c.lineWidth = 2;
      c.stroke();
    }
    c.fillStyle = "#56616d";
    c.font = `600 12px ${FONT}`;
    c.fillText(electric ? "BATTERY" : "FUEL", 73, 204);
    c.fillText("GEAR", 439, 204);
    for (let i = 0; i < 10; i++) {
      c.beginPath();
      c.arc(186 + i * 15.5, 18, 5, 0, Math.PI * 2);
      c.fillStyle = "#14181d";
      c.fill();
    }
  }

  _dialsSport(c, mph, electric) {
    const d = this.shownDials;
    const v = this.vehicle;
    const cx = 256;
    const cy = 138;
    const r = 112;
    const max = electric ? 100 : this._revTop();
    const frac = clamp(d.rev / max, 0, 1);
    const over = !electric && d.rev >= v.redline * 0.97;
    c.lineCap = "butt";
    c.beginPath();
    c.arc(cx, cy, r - 16, A0, A0 + SWEEP * frac);
    c.lineWidth = 12;
    c.strokeStyle = over ? "#ff3322" : this.style.accentHex;
    c.stroke();
    // Shift lights: green, then amber, then red, as the revs near the limit.
    const near = electric ? 0 : clamp((d.rev / v.redline - 0.62) / 0.36, 0, 1);
    const lit = Math.round(near * 10);
    const flash = over && Math.floor(performance.now() / 90) % 2 === 0;
    for (let i = 0; i < lit; i++) {
      c.beginPath();
      c.arc(186 + i * 15.5, 18, 5, 0, Math.PI * 2);
      c.fillStyle = flash ? "#3a6bff" : i < 4 ? "#33dd66" : i < 7 ? "#ffcc22" : "#ff3322";
      c.fill();
    }
    c.textAlign = "center";
    c.fillStyle = "#f2f6fa";
    c.font = `800 62px ${FONT}`;
    c.fillText(String(d.speed), cx, cy + 20);
    c.fillStyle = "#8a96a3";
    c.font = `600 15px ${FONT}`;
    c.fillText(mph ? "mph" : "km/h", cx, cy + 44);
    // Gear.
    c.fillStyle = d.gear === 0 ? "#ffb020" : "#f2f6fa";
    c.font = `800 72px ${FONT}`;
    c.fillText(d.gear === 0 ? "R" : electric ? "D" : String(d.gear), 439, 165);
    // Fuel: eight bars up the left panel.
    const low = d.fuel <= 20;
    for (let i = 0; i < 8; i++) {
      const on = d.fuel > i * 12.5 + 2;
      c.fillStyle = !on ? "#151a20" : low ? "#ffb020" : electric ? "#52d0ff" : "#e8edf2";
      c.fillRect(52, 176 - i * 13, 42, 9);
    }
    icon(c, 46, 86, "fuel", d.warn & 1 ? "#ffb020" : "#1a1f25");
    icon(c, 73, 86, "warn", d.warn & 2 ? "#ff4433" : "#1a1f25");
    icon(c, 101, 86, "lamp", d.warn & 4 ? "#3ddc84" : "#1a1f25");
  }

  // --- A screen: a rev (or power) arc round the gear on the left, the speed
  // in big figures, the clock, and a fuel (or charge) bar.
  _faceDigital(c, mph, electric) {
    const g = c.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, "#03060b");
    g.addColorStop(1, "#0b1422");
    c.fillStyle = g;
    c.fillRect(0, 0, 512, 256);
    c.lineCap = "round";
    c.beginPath();
    c.arc(124, 136, 92, A0, A0 + SWEEP);
    c.lineWidth = 10;
    c.strokeStyle = "#152030";
    c.stroke();
    c.lineCap = "butt";
    c.fillStyle = "#5d6f84";
    c.textAlign = "center";
    c.font = `600 13px ${FONT}`;
    c.fillText(electric ? "POWER" : "RPM", 124, 200);
    c.textAlign = "left";
    c.fillText(electric ? "CHARGE" : "FUEL", 262, 212);
    c.textAlign = "center";
    c.fillText(mph ? "mph" : "km/h", 372, 186);
    c.fillStyle = "#1a2636";
    roundRect(c, 262, 220, 222, 9, 4.5);
    c.fill();
    // A thin line of the car's colour along the bottom.
    c.fillStyle = this.style.accentHex;
    c.globalAlpha = 0.55;
    c.fillRect(40, 250, 432, 2);
    c.globalAlpha = 1;
  }

  _dialsDigital(c, mph, electric) {
    const d = this.shownDials;
    const v = this.vehicle;
    const frac = clamp(electric ? d.rev / 100 : d.rev / this._revTop(), 0, 1);
    if (frac > 0.005) {
      c.lineCap = "round";
      c.beginPath();
      c.arc(124, 136, 92, A0, A0 + SWEEP * frac);
      c.lineWidth = 10;
      c.strokeStyle = !electric && d.rev >= v.redline * 0.95 ? "#ff3b2f" : this.style.accentHex;
      c.stroke();
      c.lineCap = "butt";
    }
    c.textAlign = "center";
    c.fillStyle = d.gear === 0 ? "#ffb020" : "#eef3f8";
    c.font = `700 56px ${FONT}`;
    c.fillText(d.gear === 0 ? "R" : electric ? "D" : String(d.gear), 124, 156);
    c.fillStyle = "#f4f8fc";
    c.font = `300 96px ${FONT}`;
    c.fillText(String(d.speed), 372, 156);
    c.textAlign = "right";
    c.fillStyle = "#9fb0c2";
    c.font = `500 20px ${FONT}`;
    c.fillText(d.clock, 484, 36);
    const low = d.fuel <= 20;
    c.fillStyle = low ? "#ffb020" : electric ? "#52d0ff" : "#dfe8f0";
    roundRect(c, 262, 220, Math.max(9, 222 * (d.fuel / 100)), 9, 4.5);
    c.fill();
    c.fillText(`${d.fuel}%`, 484, 212);
    icon(c, 284, 34, "fuel", d.warn & 1 ? "#ffb020" : "#141c26");
    icon(c, 312, 34, "warn", d.warn & 2 ? "#ff4433" : "#141c26");
    icon(c, 342, 34, "lamp", d.warn & 4 ? "#3ddc84" : "#141c26");
  }

  // --- An old car's: cream dials in chrome rims, a little fuel gauge
  // between, and three lamps above it. Needles only, no figures.
  _faceClassic(c, mph, electric, top) {
    c.fillStyle = "#0a0705";
    c.fillRect(0, 0, 512, 256);
    const max = electric ? 100 : this._revTop();
    classicDial(c, 112, 132, 104, max, electric ? 20 : 1000, electric ? 10 : 500, (n) => (electric ? n : n / 1000), electric ? 101 : this.vehicle.redline, electric ? "POWER" : "RPM x 1000");
    const major = top > 200 ? 40 : 20;
    classicDial(c, 400, 132, 104, top, major, major / 2, (n) => n, top + 1, mph ? "MPH" : "KM/H");
    // Fuel gauge.
    c.beginPath();
    c.arc(256, 168, 46, 0, Math.PI * 2);
    c.fillStyle = "#efe6cf";
    c.fill();
    c.lineWidth = 6;
    c.strokeStyle = "#cfd2d6";
    c.stroke();
    c.lineWidth = 2;
    c.strokeStyle = "#1a1510";
    for (let i = 0; i <= 4; i++) {
      const a = Math.PI * (1.2 + (0.6 * i) / 4);
      c.beginPath();
      c.moveTo(256 + Math.cos(a) * 30, 168 + Math.sin(a) * 30);
      c.lineTo(256 + Math.cos(a) * 40, 168 + Math.sin(a) * 40);
      c.stroke();
    }
    c.fillStyle = "#1a1510";
    c.textAlign = "center";
    c.font = "700 13px Georgia, 'Times New Roman', serif";
    c.fillText("E", 256 + Math.cos(Math.PI * 1.2) * 22, 168 + Math.sin(Math.PI * 1.2) * 22 + 5);
    c.fillText("F", 256 + Math.cos(Math.PI * 1.8) * 22, 168 + Math.sin(Math.PI * 1.8) * 22 + 5);
    c.font = "600 10px Georgia, 'Times New Roman', serif";
    c.fillText(electric ? "CHARGE" : "FUEL", 256, 196);
  }

  _dialsClassic(c, electric, top) {
    const d = this.shownDials;
    const max = electric ? 100 : this._revTop();
    needle(c, 112, 132, 104, d.rev / max, "#c0261a", "#2b2b2b");
    needle(c, 400, 132, 104, d.speed / top, "#c0261a", "#2b2b2b");
    // Fuel needle, from E (left) to F (right).
    const a = Math.PI * (1.2 + 0.6 * clamp(d.fuel / 100, 0, 1));
    c.beginPath();
    c.moveTo(256, 168);
    c.lineTo(256 + Math.cos(a) * 36, 168 + Math.sin(a) * 36);
    c.lineWidth = 3;
    c.strokeStyle = "#c0261a";
    c.stroke();
    c.beginPath();
    c.arc(256, 168, 5, 0, Math.PI * 2);
    c.fillStyle = "#2b2b2b";
    c.fill();
    // Lamps: low fuel (amber), damage (red), headlights (green).
    [[220, d.warn & 1, "#ffae22"], [256, d.warn & 2, "#ff3b22"], [292, d.warn & 4, "#44e070"]].forEach(([x, on, colour]) => {
      c.beginPath();
      c.arc(x, 62, 9, 0, Math.PI * 2);
      c.fillStyle = on ? colour : "#2a2420";
      c.fill();
      c.lineWidth = 3;
      c.strokeStyle = "#9da1a6";
      c.stroke();
    });
  }

  // ---------- The dashcam's screen ----------

  _dashcamScreen() {
    if (!this.dashcamShape) return;
    const v = this.vehicle;
    const mph = this.settings.units === "mph";
    drawDashcam(this.dashcam.getContext(), this.dashcamShape, {
      clock: this.daynight.clock,
      night: this.daynight.night,
      speed: Math.round(Math.abs(v.forwardSpeed) * (mph ? 2.23694 : 3.6)),
      unit: mph ? "MPH" : "KM/H",
      recording: this.recording,
      travelled: this.odometer,
      steer: v.steerInput ?? 0,
      accent: this.style.accentHex,
      flash: Math.floor(performance.now() / 600) % 2 === 0,
    });
    this.dashcam.update();
  }

  // ---------- The centre screen ----------

  // The rear camera (parking.js), whose picture this car's screen shows too.
  setRear(parking) {
    this.rear = parking;
    this.rearMat.albedoTexture = parking.rtt;
  }

  // The live picture on or off. (Made the first time you reverse in this
  // vehicle; cut to the shape of its place, so nothing is stretched.)
  _showRear(on) {
    this.rearOn = on;
    this.screenTimer = 0;
    if (on && !this.rearMesh) {
      const { S, nS, ws, hs, group = 1 } = this.rearAt;
      const [x0, y0, x1, y1] = pictureArea(this.design, this.rear.design);
      const w = (x1 - x0) * ws;
      const h = (y1 - y0) * hs;
      const at = add(add(add(S, scale(rightOf(nS), ((x0 + x1) / 2 - 0.5) * ws)), scale(upOf(nS), (0.5 - (y0 + y1) / 2) * hs)), scale(nS, 0.002));
      this.rearMesh = this._panel("cabinRear", at, nS, w, h, this.rearMat);
      this.rearMesh.renderingGroupId = group;
      const view = this.rear.design.view[0] / this.rear.design.view[1];
      const cut = w / h / view; // (under 1: narrower than the picture)
      const u = Math.min(1, cut) / 2;
      const v = Math.min(1, 1 / cut) / 2;
      this.rearMesh.setVerticesData(VertexBuffer.UVKind, [0.5 - u, 0.5 - v, 0.5 + u, 0.5 - v, 0.5 + u, 0.5 + v, 0.5 - u, 0.5 + v]);
    }
    this.rearMesh?.setEnabled(on);
  }

  // The sat nav (satnav.js draws this vehicle's own design).
  _screen() {
    const v = this.vehicle;
    const mph = this.settings.units === "mph";
    if (this.rearOn) {
      const { zones, nearest, design, words } = this.rear;
      drawRearScreen(this.screen.getContext(), this.design, design, { zones, near: nearest, text: words, flash: Math.floor(performance.now() / 250) % 2 === 1 });
      this.screen.update();
      return;
    }
    const h = ((v.heading % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    const limitKmh = speedLimitAt(v.x, v.z);
    // Where you're going (the minimap's destination), and how far by the route.
    const st = this.minimap?.state;
    let dest = null;
    if (st?.destination?.name) {
      const r = st.route;
      const left = r?.points?.length ? (r.length * Math.max(0, r.points.length - st.progress)) / r.points.length : Math.hypot(st.destination.x - v.x, st.destination.z - v.z);
      dest = { name: st.destination.name, dist: distText(left, mph) };
    }
    const fare = 2.8 + (this.odometer / 1000) * (mph ? 2.6 : 1.6);
    drawSatnav(this.screen.getContext(), this.design, {
      map: this.minimap,
      view: this.navView,
      nav: this.navGuide?.state ?? null,
      turnText: this.navGuide?.state ? distText(this.navGuide.state.metres, mph) : "",
      pace: v.speed,
      clock: this.daynight.clock,
      heading: h,
      dir: Math.round(h / (Math.PI / 4)) % 8,
      speed: Math.round(Math.abs(v.forwardSpeed) * (mph ? 2.23694 : 3.6)),
      unit: mph ? "mph" : "km/h",
      limit: mph ? Math.round((limitKmh * 0.621371) / 5) * 5 : limitKmh,
      dest,
      fuel: this.fuel.level,
      night: this.daynight.night,
      alt: v.y ?? 0,
      fare: `£${fare.toFixed(2)}`,
      flash: Math.floor(performance.now() / 500) % 2 === 1,
    });
    this.screen.update();
  }
}

function roundRect(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

// A round dial: marks every `minor`, numbers every `major`, red from `red` up.
function dialFace(c, cx, cy, r, max, major, minor, label, red, caption, px = 17) {
  c.beginPath();
  c.arc(cx, cy, r, 0, Math.PI * 2);
  c.fillStyle = "#0a0d11";
  c.fill();
  c.lineWidth = 3;
  c.strokeStyle = "#252c34";
  c.stroke();
  if (red < max) {
    c.beginPath();
    c.arc(cx, cy, r - 10, A0 + (SWEEP * red) / max, A0 + SWEEP);
    c.lineWidth = 8;
    c.strokeStyle = "#a8241c";
    c.stroke();
  }
  c.strokeStyle = "#c9d2dc";
  c.fillStyle = "#c9d2dc";
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.font = `600 ${px}px ${FONT}`;
  for (let n = 0; n <= max + 0.001; n += minor) {
    const a = A0 + (SWEEP * n) / max;
    const big = Math.abs(n / major - Math.round(n / major)) < 0.001;
    const r0 = r - (big ? 20 : 13);
    c.lineWidth = big ? 3 : 1.5;
    c.beginPath();
    c.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    c.lineTo(cx + Math.cos(a) * (r - 5), cy + Math.sin(a) * (r - 5));
    c.stroke();
    if (big) c.fillText(String(label(n)), cx + Math.cos(a) * (r - 36), cy + Math.sin(a) * (r - 36));
  }
  c.textBaseline = "alphabetic";
  if (caption) {
    c.fillStyle = "#7d8a98";
    c.font = `500 13px ${FONT}`;
    c.fillText(caption, cx, cy + 52);
  }
}

function needle(c, cx, cy, r, frac, colour = "#ff5a1f", hub = "#1b2026") {
  c.save();
  c.translate(cx, cy);
  c.rotate(A0 + SWEEP * clamp(frac, 0, 1.03));
  c.beginPath();
  c.moveTo(-14, -4);
  c.lineTo(r - 16, -1.3);
  c.lineTo(r - 16, 1.3);
  c.lineTo(-14, 4);
  c.closePath();
  c.fillStyle = colour;
  c.fill();
  c.restore();
  c.beginPath();
  c.arc(cx, cy, 9, 0, Math.PI * 2);
  c.fillStyle = hub;
  c.fill();
}

// An old car's dial: cream, in a chrome rim, black marks and serif numbers.
function classicDial(c, cx, cy, r, max, major, minor, label, red, caption) {
  c.beginPath();
  c.arc(cx, cy, r, 0, Math.PI * 2);
  c.fillStyle = "#efe6cf";
  c.fill();
  c.lineWidth = 8;
  c.strokeStyle = "#d9dcdf";
  c.stroke();
  c.beginPath();
  c.arc(cx, cy, r - 4, 0, Math.PI * 2);
  c.lineWidth = 1.5;
  c.strokeStyle = "#6e7276";
  c.stroke();
  if (red < max) {
    c.beginPath();
    c.arc(cx, cy, r - 13, A0 + (SWEEP * red) / max, A0 + SWEEP);
    c.lineWidth = 7;
    c.strokeStyle = "#b8261c";
    c.stroke();
  }
  c.strokeStyle = "#1a1510";
  c.fillStyle = "#1a1510";
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.font = "700 17px Georgia, 'Times New Roman', serif";
  for (let n = 0; n <= max + 0.001; n += minor) {
    const a = A0 + (SWEEP * n) / max;
    const big = Math.abs(n / major - Math.round(n / major)) < 0.001;
    c.lineWidth = big ? 3 : 1.5;
    c.beginPath();
    c.moveTo(cx + Math.cos(a) * (r - (big ? 24 : 18)), cy + Math.sin(a) * (r - (big ? 24 : 18)));
    c.lineTo(cx + Math.cos(a) * (r - 9), cy + Math.sin(a) * (r - 9));
    c.stroke();
    if (big) c.fillText(String(label(n)), cx + Math.cos(a) * (r - 38), cy + Math.sin(a) * (r - 38));
  }
  c.textBaseline = "alphabetic";
  c.font = "600 12px Georgia, 'Times New Roman', serif";
  c.fillStyle = "#4a4036";
  c.fillText(caption, cx, cy + 50);
}

// Small warning symbols, about 20 px across.
// Where each kind of dials has its indicator arrows: [left x, right x, y].
const ARROWS = { round: [204, 308, 46], sport: [40, 472, 34], digital: [252, 372, 34], classic: [40, 472, 34] };

function icon(c, x, y, kind, colour) {
  c.fillStyle = colour;
  c.strokeStyle = colour;
  c.lineWidth = 2;
  if (kind === "left" || kind === "right") {
    // A fat arrow: a head and a short tail.
    const s = kind === "left" ? -1 : 1;
    c.beginPath();
    c.moveTo(x + s * 13, y);
    c.lineTo(x + s * 1, y - 11);
    c.lineTo(x + s * 1, y - 5);
    c.lineTo(x - s * 12, y - 5);
    c.lineTo(x - s * 12, y + 5);
    c.lineTo(x + s * 1, y + 5);
    c.lineTo(x + s * 1, y + 11);
    c.closePath();
    c.fill();
  } else if (kind === "fuel") {
    c.fillRect(x - 7, y - 8, 9, 16);
    c.beginPath();
    c.moveTo(x + 2, y - 4);
    c.lineTo(x + 7, y - 1);
    c.lineTo(x + 7, y + 6);
    c.stroke();
  } else if (kind === "warn") {
    c.beginPath();
    c.moveTo(x, y - 9);
    c.lineTo(x + 10, y + 8);
    c.lineTo(x - 10, y + 8);
    c.closePath();
    c.fill();
    c.fillStyle = "#020304";
    c.fillRect(x - 1.2, y - 3, 2.4, 6.5);
    c.fillRect(x - 1.2, y + 4.5, 2.4, 2);
  } else {
    c.beginPath();
    c.arc(x - 2, y, 7, -Math.PI / 2, Math.PI / 2);
    c.closePath();
    c.fill();
    for (const dy of [-5, 0, 5]) {
      c.beginPath();
      c.moveTo(x - 4, y + dy);
      c.lineTo(x - 11, y + dy + 1.5);
      c.stroke();
    }
  }
}
