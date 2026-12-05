// Playable preview H: the house and street (play-world.js) in PlayCanvas,
// with look A's full recipe as preview H has it: colour + normal + ARM
// pictures, 2 shadow cascades, MSAA 4, bloom, ACES, colour grading.
// Drive, get out, walk in, switch things on (play-ui.js).
//
// PlayCanvas is right-handed: the shared data is left-handed, so z is
// negated on the way in, and turns about y change sign.
import * as pc from "playcanvas";
import glueUrl from "three/examples/jsm/libs/basis/basis_transcoder.js?url";
import wasmUrl from "three/examples/jsm/libs/basis/basis_transcoder.wasm?url";
import { WORLD, createPlay, createTvPicture } from "./play-ui.js";
import { PLAIN, TEXTURED, GLASS_ALPHA, LIGHT_COLOUR } from "./play-world.js";
import { treeCards, treeSpot, TRUNK } from "./world-geo.js";
import { KERB, TRAFFIC_KINDS, PLAYER_CAR } from "./scene-data.js";
import { trafficLayout, trafficPose } from "./route.js";

const ASSETS = "../assets/";
const STAMP = `?v=${typeof __BUILD__ === "undefined" ? "dev" : __BUILD__}`;
const NAME = "H · Play: PlayCanvas";
const BULB = 1.0; // indoor light strength when on (set by eye to match A)
const DEG = 180 / Math.PI;
// (PlayCanvas takes colours in sRGB; the shared numbers are linear.)
const srgb = (r, g, b) => new pc.Color(r ** (1 / 2.2), g ** (1 / 2.2), b ** (1 / 2.2));

function toMesh(device, { p, n, uv, i }) {
  const pos = Float32Array.from(p);
  const nor = Float32Array.from(n);
  for (let k = 2; k < pos.length; k += 3) {
    pos[k] = -pos[k];
    nor[k] = -nor[k];
  }
  const mesh = new pc.Mesh(device);
  mesh.setPositions(pos);
  mesh.setNormals(nor);
  mesh.setUvs(0, uv);
  mesh.setIndices(p.length / 3 > 65535 ? Uint32Array.from(i) : Uint16Array.from(i));
  mesh.update();
  return mesh;
}
function geomArrays(geom, dx = 0, dy = 0, dz = 0) {
  const p = geom.positions.slice();
  for (let k = 0; k < p.length; k += 3) {
    p[k] += dx;
    p[k + 1] += dy;
    p[k + 2] += dz;
  }
  return { p, n: geom.normals.slice(), uv: geom.uvs ? geom.uvs.slice() : new Array((p.length / 3) * 2).fill(0), i: geom.indices.slice() };
}
function joinArrays(list) {
  const out = { p: [], n: [], uv: [], i: [] };
  for (const a of list) {
    const base = out.p.length / 3;
    out.p.push(...a.p);
    out.n.push(...a.n);
    out.uv.push(...a.uv);
    for (const k of a.i) out.i.push(k + base);
  }
  return out;
}
function nativeMesh(device, a) {
  const mesh = new pc.Mesh(device);
  mesh.setPositions(a.p);
  mesh.setNormals(a.n);
  mesh.setUvs(0, a.uv);
  mesh.setIndices(a.p.length / 3 > 65535 ? Uint32Array.from(a.i) : Uint16Array.from(a.i));
  mesh.update();
  return mesh;
}

export async function run() {
  const canvas = document.getElementById("view");
  pc.basisInitialize({ glueUrl, wasmUrl, lazyInit: false, numWorkers: 4 });
  const device = await pc.createGraphicsDevice(canvas, { deviceTypes: [pc.DEVICETYPE_WEBGL2], antialias: false, powerPreference: "high-performance" });
  device.maxPixelRatio = Math.min(1.4, window.devicePixelRatio || 1);
  const opts = new pc.AppOptions();
  opts.graphicsDevice = device;
  opts.componentSystems = [pc.RenderComponentSystem, pc.CameraComponentSystem, pc.LightComponentSystem];
  opts.resourceHandlers = [pc.TextureHandler, pc.ContainerHandler];
  const app = new pc.AppBase(canvas);
  app.init(opts);
  app.setCanvasFillMode(pc.FILLMODE_FILL_WINDOW);
  app.setCanvasResolution(pc.RESOLUTION_AUTO);
  window.addEventListener("resize", () => app.resizeCanvas());
  app.start();
  app.autoRender = false;

  const load = (name, type, url, data = {}, filename) =>
    new Promise((res, rej) => {
      const a = new pc.Asset(name, type, { url, filename }, data);
      a.on("load", () => res(a));
      a.on("error", (e) => rej(new Error(`${url}: ${e}`)));
      app.assets.add(a);
      app.assets.load(a);
    });

  // ----- Sky, sun (2 shadow cascades), fog -----
  const [sunJson, hdr] = await Promise.all([fetch(`${ASSETS}sky/sun.json`).then((r) => r.json()), load("sky", "texture", `${ASSETS}sky/sky_2k.hdr`, { mipmaps: false })]);
  const skyTex = hdr.resource;
  app.scene.skybox = pc.EnvLighting.generateSkyboxCubemap(skyTex);
  app.scene.envAtlas = pc.EnvLighting.generateAtlas(pc.EnvLighting.generateLightingSource(skyTex));
  app.scene.skyboxIntensity = 0.9;
  app.scene.exposure = 1.05;
  app.scene.fog.type = pc.FOG_EXP2;
  app.scene.fog.density = 0.0011;
  app.scene.fog.color = new pc.Color(0.64, 0.71, 0.79);
  const toSun = new pc.Vec3(sunJson.direction[0], sunJson.direction[1], -sunJson.direction[2]).normalize();
  const sun = new pc.Entity("sun");
  sun.addComponent("light", {
    type: "directional",
    color: new pc.Color(1, 0.975, 0.945),
    intensity: 1.25,
    castShadows: true,
    numCascades: 2,
    shadowDistance: 100,
    shadowResolution: 1024,
    cascadeDistribution: 0.8,
    cascadeBlend: 0.08,
    shadowType: pc.SHADOW_PCF3_32F,
    shadowBias: 0.2,
    normalOffsetBias: 0.05,
  });
  {
    const down = new pc.Vec3(0, -1, 0);
    const ray = toSun.clone().mulScalar(-1);
    const axis = new pc.Vec3().cross(down, ray).normalize();
    sun.setRotation(new pc.Quat().setFromAxisAngle(axis, Math.acos(down.dot(ray)) * DEG));
  }
  app.root.addChild(sun);
  const camera = new pc.Entity("camera");
  camera.addComponent("camera", { clearColor: new pc.Color(0.62, 0.7, 0.8), fov: 0.95 * DEG, nearClip: 0.1, farClip: 2000, toneMapping: pc.TONEMAP_ACES, gammaCorrection: pc.GAMMA_SRGB });
  app.root.addChild(camera);
  // (As preview H: grading contrast stays at 1, as PlayCanvas grades before tone mapping.)
  const frame = new pc.CameraFrame(app, camera.camera);
  frame.rendering.samples = 4;
  frame.rendering.toneMapping = pc.TONEMAP_ACES;
  frame.bloom.intensity = 0.02;
  frame.bloom.threshold = 0.92;
  frame.grading.enabled = true;
  frame.grading.contrast = 1;
  frame.grading.saturation = 1.06;
  frame.vignette.intensity = 0.4;
  frame.vignette.inner = 0.5;
  frame.vignette.outer = 1.2;
  frame.update();

  // ----- Surfaces -----
  const texCache = new Map();
  const tex = (file, colour = true) => {
    if (!texCache.has(file)) texCache.set(file, load(file, "texture", `${ASSETS}textures/${file}.ktx2`, { srgb: colour, anisotropy: 4 }).then((a) => a.resource));
    return texCache.get(file);
  };
  const plain = (kind) => {
    const [r, g, b, metal, rough] = PLAIN[kind];
    const m = new pc.StandardMaterial();
    m.useMetalness = true;
    m.diffuse = srgb(r, g, b);
    m.metalness = metal;
    m.gloss = 1 - rough;
    return m;
  };
  const mats = new Map();
  const mat = async (kind) => {
    if (!mats.has(kind)) {
      let m;
      if (TEXTURED.has(kind)) {
        m = new pc.StandardMaterial();
        m.useMetalness = true;
        const arm = await tex(`${kind}_arm`, false);
        m.diffuseMap = await tex(`${kind}_color`);
        m.normalMap = await tex(`${kind}_normal`, false);
        m.aoMap = arm;
        m.aoMapChannel = "r";
        m.glossMap = arm;
        m.glossMapChannel = "g";
        m.glossInvert = true;
        m.gloss = 1;
        m.metalnessMap = arm;
        m.metalnessMapChannel = "b";
        m.metalness = 1;
      } else {
        m = plain(kind);
        if (kind === "glass") {
          m.opacity = GLASS_ALPHA;
          m.blendType = pc.BLEND_NORMAL;
          m.depthWrite = false;
        }
      }
      m.update();
      mats.set(kind, m);
    }
    return mats.get(kind);
  };
  const addRender = (name, meshInstances, cast = true) => {
    const e = new pc.Entity(name);
    e.addComponent("render", { meshInstances, castShadows: cast, receiveShadows: true });
    app.root.addChild(e);
    return e;
  };
  const instFormat = pc.VertexFormat.getDefaultInstancingFormat(device);
  const instBuffer = (data, dynamic) => new pc.VertexBuffer(device, instFormat, data.length / 16, { usage: dynamic ? pc.BUFFER_DYNAMIC : pc.BUFFER_STATIC, data });
  const _m = new pc.Mat4();
  const _q = new pc.Quat();
  const _p = new pc.Vec3();
  const _s = new pc.Vec3();
  const placeInto = (out, at, x, y, z, yaw, s = 1, model = false) => {
    _q.setFromEulerAngles(0, (model ? Math.PI - yaw : -yaw) * DEG, 0);
    _m.setTRS(_p.set(x, y, -z), _q, _s.set(s, s, s));
    out.set(_m.data, at * 16);
  };

  // ----- Street and house -----
  const NO_CAST = /^(grass#ground|asphalt|paint|pavers#(drive|path|pwgap)|wood|tile|rug|glass)/;
  for (const [key, { kind, geo }] of WORLD.geos) addRender(`w_${key}`, [new pc.MeshInstance(toMesh(device, geo), await mat(kind))], !NO_CAST.test(key));

  // ----- Trees and street lamps, drawn many times each -----
  const instanced = (name, mesh, material, list, place) => {
    const data = new Float32Array(list.length * 16);
    list.forEach((it, k) => place(data, k, it));
    const mi = new pc.MeshInstance(mesh, material);
    mi.setInstancing(instBuffer(data, false));
    addRender(name, [mi]);
  };
  const bark = new pc.StandardMaterial();
  bark.diffuseMap = await tex("bark_color");
  bark.normalMap = await tex("bark_normal", false);
  bark.useMetalness = true;
  bark.metalness = 0;
  bark.gloss = 0.1;
  bark.update();
  const leafMat = async (file) => {
    const m = new pc.StandardMaterial();
    const t = await tex(file);
    m.diffuseMap = t;
    m.opacityMap = t;
    m.opacityMapChannel = "a";
    m.alphaTest = 0.45;
    m.cull = pc.CULLFACE_NONE;
    m.twoSidedLighting = true;
    m.useMetalness = true;
    m.metalness = 0;
    m.gloss = 0.15;
    m.update();
    return m;
  };
  for (const kind of ["broad", "fir"]) {
    const list = WORLD.trees.filter((t) => t.kind === kind);
    const at = (data, k, t) => {
      const s = treeSpot(t);
      placeInto(data, k, s.x, s.y, s.z, s.yaw, s.s);
    };
    instanced(`leaves_${kind}`, toMesh(device, treeCards(kind)), await leafMat(kind === "fir" ? "leaves_fir" : "leaves_broad"), list, at);
    const [th, r0, r1] = TRUNK[kind];
    const trunk = nativeMesh(device, geomArrays(new pc.ConeGeometry({ baseRadius: r0, peakRadius: r1, height: th, heightSegments: 1, capSegments: 8 }), 0, th / 2 - 0.3, 0));
    instanced(`trunk_${kind}`, trunk, bark, list, at);
  }
  {
    const lamp = joinArrays([
      geomArrays(new pc.ConeGeometry({ baseRadius: 0.1, peakRadius: 0.065, height: 7, heightSegments: 1, capSegments: 10 }), 0, 3.5, 0),
      geomArrays(new pc.BoxGeometry({ halfExtents: new pc.Vec3(0.7, 0.05, 0.05) }), 0.7, 6.9, 0),
      geomArrays(new pc.BoxGeometry({ halfExtents: new pc.Vec3(0.35, 0.08, 0.16) }), 1.35, 6.82, 0),
    ]);
    instanced("lamps", nativeMesh(device, lamp), await mat("lamp"), WORLD.lamps, (data, k, l) => placeInto(data, k, l.x, KERB, l.z, l.face > 0 ? 0 : Math.PI));
  }

  // ----- Doors, lamps and the TV -----
  const darkwood = await mat("darkwood");
  const doorEntities = WORLD.doors.map((d) => ({ d, e: addRender(`door_${d.id}`, [new pc.MeshInstance(toMesh(device, d.geo), darkwood)]) }));
  const bulbs = WORLD.lights.map((l) => {
    const shade = plain("shade");
    shade.update();
    addRender(`fixture_${l.id}`, [new pc.MeshInstance(toMesh(device, l.fixture), shade)], false);
    const e = new pc.Entity(`bulb_${l.id}`);
    // (Off: intensity 0, kept in the scene so switching never rebuilds a shader.)
    e.addComponent("light", { type: "omni", color: srgb(...LIGHT_COLOUR), intensity: 0, range: l.range, falloffMode: pc.LIGHTFALLOFF_INVERSESQUARED, castShadows: false });
    e.setPosition(l.pos[0], l.pos[1], -l.pos[2]);
    app.root.addChild(e);
    return { l, shade, light: e.light, on: null };
  });
  const tvPic = createTvPicture();
  const tvTex = new pc.Texture(device, { width: 256, height: 144, format: pc.PIXELFORMAT_RGBA8, mipmaps: false, minFilter: pc.FILTER_LINEAR, magFilter: pc.FILTER_LINEAR, addressU: pc.ADDRESS_CLAMP_TO_EDGE, addressV: pc.ADDRESS_CLAMP_TO_EDGE, flipY: true });
  tvTex.setSource(tvPic.canvas);
  const tvMat = plain("screen");
  tvMat.emissiveMap = tvTex;
  tvMat.emissive = new pc.Color(1, 1, 1);
  tvMat.update();
  addRender("tv_screen", [new pc.MeshInstance(toMesh(device, WORLD.tv.geo), tvMat)], false);

  // ----- Cars -----
  const loadCar = (file) => load(file, "container", `${ASSETS}vehicles/${file}.glb${STAMP}`, {}, `${file}.glb`);
  const seen = new Set();
  const restyle = (m) => {
    if (!m || seen.has(m)) return m;
    seen.add(m);
    if (/glass/i.test(m.name)) {
      m.opacity = Math.min(m.opacity, 0.6);
      m.blendType = pc.BLEND_NORMAL;
    }
    m.update();
    return m;
  };
  const you = (await loadCar(PLAYER_CAR)).resource.instantiateRenderEntity();
  for (const r of you.findComponents("render")) {
    r.castShadows = r.receiveShadows = true;
    for (const mi of r.meshInstances) restyle(mi.material);
  }
  app.root.addChild(you);
  // Traffic: the southbound lane and the parked cars (your lane stays clear).
  const cars = trafficLayout(20).filter((c) => c.lane !== "nb");
  const kinds = {};
  for (const kind of TRAFFIC_KINDS) {
    const src = (await loadCar(`${kind}_lod`)).resource.instantiateRenderEntity();
    src.syncHierarchy();
    const byMat = new Map();
    const nm = new pc.Mat3();
    for (const r of src.findComponents("render")) {
      for (const mi of r.meshInstances) {
        const mesh = mi.mesh;
        const p = [];
        const n = [];
        const uv = [];
        const idx = [];
        const count = mesh.getPositions(p);
        mesh.getNormals(n);
        if (!mesh.getUvs(0, uv)) uv.length = 0;
        mesh.getIndices(idx);
        const w = mi.node.getWorldTransform();
        nm.invertMat4(w).transpose();
        const v = new pc.Vec3();
        for (let k = 0; k < count; k++) {
          w.transformPoint(v.set(p[k * 3], p[k * 3 + 1], p[k * 3 + 2]), v);
          p[k * 3] = v.x;
          p[k * 3 + 1] = v.y;
          p[k * 3 + 2] = v.z;
          nm.transformVector(v.set(n[k * 3], n[k * 3 + 1], n[k * 3 + 2]), v).normalize();
          n[k * 3] = v.x;
          n[k * 3 + 1] = v.y;
          n[k * 3 + 2] = v.z;
        }
        if (uv.length < count * 2) uv.length = count * 2;
        const m = restyle(mi.material);
        if (!byMat.has(m)) byMat.set(m, []);
        byMat.get(m).push({ p, n, uv: Array.from(uv, (x) => x ?? 0), i: idx.length ? idx : [...Array(count).keys()] });
      }
    }
    src.destroy();
    const mine = cars.filter((c) => c.kind === kind);
    const data = new Float32Array(Math.max(1, mine.length) * 16);
    const vb = instBuffer(data, true);
    const parts = [];
    for (const [m, list] of byMat) {
      const mi = new pc.MeshInstance(nativeMesh(device, joinArrays(list)), m);
      mi.setInstancing(vb);
      mi.instancingCount = mine.length;
      parts.push(mi);
    }
    addRender(`traffic_${kind}`, parts);
    kinds[kind] = { data, vb, cars: mine };
  }

  // ----- Each frame: copy the game's state onto the scene -----
  const apply = (game) => {
    const { S } = game;
    you.setPosition(S.car.x, S.car.y, -S.car.z);
    you.setEulerAngles(0, (Math.PI - S.car.yaw) * DEG, 0);
    for (const { d, e } of doorEntities) {
      e.setPosition(d.hinge[0], d.hinge[1], -d.hinge[2]);
      e.setEulerAngles(0, -game.doorYaw(d) * DEG, 0);
    }
    for (const b of bulbs) {
      const on = S.light[b.l.id];
      if (on === b.on) continue;
      b.on = on;
      b.light.intensity = on ? BULB * b.l.power : 0;
      b.shade.emissive = on ? srgb(...LIGHT_COLOUR) : new pc.Color(0, 0, 0);
      b.shade.emissiveIntensity = on ? 3 : 1;
      b.shade.update();
    }
    if (tvPic.update(S.clock, S.tv)) tvTex.upload();
    for (const k of Object.values(kinds)) {
      k.cars.forEach((car, i) => {
        const q = trafficPose(car, S.clock);
        placeInto(k.data, i, q.x, 0, q.z, q.yaw, 1, true);
      });
      k.vb.setData(k.data);
    }
    camera.setPosition(S.cam.pos[0], S.cam.pos[1], -S.cam.pos[2]);
    camera.lookAt(S.cam.target[0], S.cam.target[1], -S.cam.target[2]);
  };

  const tris = () => {
    let n = 0;
    for (const r of app.root.findComponents("render")) {
      if (!r.entity.enabled) continue;
      for (const mi of r.meshInstances) n += ((mi.mesh.primitive[0]?.count ?? 0) / 3) * (mi.instancingData ? mi.instancingCount : 1);
    }
    return Math.round(n);
  };
  const stats = () => ({ draws: app.stats.drawCalls?.total || app.stats.frame?.primitives || 0, tris: tris(), texMB: device._vram ? Math.round(device._vram.tex / 1048576) : null });
  const play = createPlay({ id: "ph", name: NAME, canvas, getStats: stats, apply });
  apply(play.game);
  app.render();
  document.getElementById("loading")?.remove();
  play.ready();
  let running = true;
  app.on("update", () => running && play.frame());
  app.on("frameend", () => running && play.done());
  app.autoRender = true;
  const gl = device.gl;
  window.__preview = {
    stop: () => {
      running = false;
      app.autoRender = false;
    },
    render: () => app.render(),
    gl,
    size: () => [gl.drawingBufferWidth, gl.drawingBufferHeight],
    update: play.at,
    game: play.game,
    setTraffic() {},
    stats,
  };
}
