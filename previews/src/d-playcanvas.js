// Previews D and H in the PlayCanvas engine (the open-source engine only),
// the third engine in the comparison (docs/preview-plan.md). Same street
// (world-geo.js), same cars, same route.
//   D  look B's recipe ("realistic, light").
//   H  look A's recipe ("the game today", full realistic): colour + normal +
//      ARM pictures, 2 shadow cascades, MSAA 4, bloom and colour grading,
//      the street left unmerged as the game has it.
//
// PlayCanvas is right-handed: the shared data is left-handed, so z is
// negated on the way in (see world-geo.js), and turns about y change sign.
import * as pc from "playcanvas";
// The Basis texture unpacker (the game's car and road pictures are KTX2).
// The same Binomial build three.js ships; PlayCanvas runs it in a worker.
import glueUrl from "three/examples/jsm/libs/basis/basis_transcoder.js?url";
import wasmUrl from "three/examples/jsm/libs/basis/basis_transcoder.wasm?url";
import { TREES, LAMPS, KERB, TRAFFIC_KINDS, PLAYER_CAR, TRAFFIC_LEVELS } from "./scene-data.js";
import { buildStreet, treeCards, treeSpot, TRUNK } from "./world-geo.js";
import { poseAt, cameraAt, SPEED, trafficLayout, trafficPose } from "./route.js";
import { createHud } from "./hud.js";

const ASSETS = "../assets/";
const STAMP = `?v=${typeof __BUILD__ === "undefined" ? "dev" : __BUILD__}`;
const NAMES = { d: "D · Realistic, light (PlayCanvas)", h: "H · Full realistic (PlayCanvas)" };
const DEG = 180 / Math.PI;
// (PlayCanvas takes colours in sRGB; the other looks' numbers are linear.)
const srgb = (r, g, b) => new pc.Color(r ** (1 / 2.2), g ** (1 / 2.2), b ** (1 / 2.2));

// Plain arrays (shared frame) -> a PlayCanvas mesh, z flipped.
function toMesh(device, { p, n, uv, c, i }, colours) {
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
  if (colours) mesh.setColors(c);
  mesh.setIndices(p.length / 3 > 65535 ? Uint32Array.from(i) : Uint16Array.from(i));
  mesh.update();
  return mesh;
}

// A PlayCanvas geometry's arrays moved by (dx, dy, dz), already in the
// engine's own frame (so not flipped again).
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

export async function run(id = "d") {
  const FULL = id === "h";
  const canvas = document.getElementById("view");
  // (Four unpacking workers, as three.js's KTX2Loader uses by default, so load times compare fairly.)
  pc.basisInitialize({ glueUrl, wasmUrl, lazyInit: false, numWorkers: 4 });
  // (H smooths edges in its own MSAA 4 picture, as look A does, so not here.)
  const device = await pc.createGraphicsDevice(canvas, { deviceTypes: [pc.DEVICETYPE_WEBGL2], antialias: !FULL, powerPreference: "high-performance" });
  // Same pixel count as the others: 1.4 pixels per point at most.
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
  app.autoRender = false; // (nothing is drawn until the street is ready)

  const load = (name, type, url, data = {}, filename) =>
    new Promise((res, rej) => {
      const a = new pc.Asset(name, type, { url, filename }, data);
      a.on("load", () => res(a));
      a.on("error", (e) => rej(new Error(`${url}: ${e}`)));
      app.assets.add(a);
      app.assets.load(a);
    });

  // ----- Light and sky (the game's sky picture and sun) -----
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
    castShadows: FULL,
    // H: look A's shadows, 2 cascades of 1024 pixels over the nearest 100 m, soft (PCF) edges.
    ...(FULL && { numCascades: 2, shadowDistance: 100, shadowResolution: 1024, cascadeDistribution: 0.8, cascadeBlend: 0.08, shadowType: pc.SHADOW_PCF3_32F, shadowBias: 0.2, normalOffsetBias: 0.05 }),
  });
  {
    // A directional light shines down its entity's -Y: turn -Y onto the sun's rays.
    const down = new pc.Vec3(0, -1, 0);
    const ray = toSun.clone().mulScalar(-1);
    const axis = new pc.Vec3().cross(down, ray).normalize();
    sun.setRotation(new pc.Quat().setFromAxisAngle(axis, Math.acos(down.dot(ray)) * DEG));
  }
  app.root.addChild(sun);
  const camera = new pc.Entity("camera");
  camera.addComponent("camera", { clearColor: new pc.Color(0.62, 0.7, 0.8), fov: 0.9 * DEG, nearClip: 0.3, farClip: 2000, toneMapping: pc.TONEMAP_ACES, gammaCorrection: pc.GAMMA_SRGB });
  app.root.addChild(camera);
  // H's effects, as look A: MSAA 4, bloom on the brightest spots, ACES tone
  // mapping, a little more colour, a soft vignette. (PlayCanvas grades before
  // tone mapping, where A's contrast of 1.12 turns every shadow black, so
  // contrast stays at 1; the pass costs the same either way.)
  if (FULL) {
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
  }

  // ----- Materials -----
  const texCache = new Map();
  // `colour`: a colour picture (sRGB); otherwise data (normal or ARM: ao, roughness, metal).
  const tex = (file, colour = true) => {
    if (!texCache.has(file)) texCache.set(file, load(file, "texture", `${ASSETS}textures/${file}.ktx2`, { srgb: colour, anisotropy: 4 }).then((a) => a.resource));
    return texCache.get(file);
  };
  const SURF = { asphalt: 1, pavers: 1, grass: 1, brick: 1, plaster: 1, sandstone: 1 };
  const PLAIN = { roof: [0.16, 0.16, 0.18, 0, 0.8], window: [0.05, 0.07, 0.09, 0, 0.08], paint: [0.85, 0.85, 0.82, 0, 0.8], lamp: [0.12, 0.13, 0.14, 0.6, 0.4] };
  const mats = new Map();
  const mat = async (kind) => {
    if (!mats.has(kind)) {
      const m = new pc.StandardMaterial();
      m.useMetalness = true;
      if (SURF[kind] && FULL) {
        // As the game's surfaceMaterial: colour + normal + ARM (ao in red,
        // roughness in green, read as gloss turned over, metal in blue).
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
      } else if (SURF[kind]) {
        m.diffuseMap = await tex(`${kind}_color`);
        m.metalness = 0;
        m.gloss = 0.1;
        m.diffuseVertexColor = true;
      } else {
        const [r, g, b, metal, rough] = PLAIN[kind];
        m.diffuse = srgb(r, g, b);
        m.metalness = metal;
        m.gloss = 1 - rough;
        m.diffuseVertexColor = !FULL && kind !== "lamp";
      }
      m.update();
      mats.set(kind, m);
    }
    return mats.get(kind);
  };
  // (`cast`: H only, whether it throws a shadow; everything catches them.)
  const addRender = (name, meshInstances, cast = true) => {
    const e = new pc.Entity(name);
    e.addComponent("render", { meshInstances, castShadows: FULL && cast, receiveShadows: FULL });
    app.root.addChild(e);
    return e;
  };
  // A vertex buffer of one 4x4 matrix per copy.
  const instFormat = pc.VertexFormat.getDefaultInstancingFormat(device);
  const instBuffer = (data, dynamic) => new pc.VertexBuffer(device, instFormat, data.length / 16, { usage: dynamic ? pc.BUFFER_DYNAMIC : pc.BUFFER_STATIC, data });
  const _m = new pc.Mat4();
  const _q = new pc.Quat();
  const _p = new pc.Vec3();
  const _s = new pc.Vec3();
  // Placed at shared-data (x, y, z) turned by shared yaw. `model`: a glTF car
  // (faces +z in its file) rather than a flipped shape from world-geo.js.
  const placeInto = (out, at, x, y, z, yaw, s = 1, model = false, sx = s, sz = s) => {
    _q.setFromEulerAngles(0, (model ? Math.PI - yaw : -yaw) * DEG, 0);
    _m.setTRS(_p.set(x, y, -z), _q, _s.set(sx, s, sz));
    out.set(_m.data, at * 16);
  };

  // ----- The street (world-geo.js; merged by kind in D, piece by piece in H as in the game) -----
  // (H has real shadows, so not the darkening painted at the foot of walls;
  // the flat ground only catches shadows, as in look A.)
  for (const [key, { kind, geo }] of buildStreet({ merge: !FULL })) {
    addRender(`w_${key}`, [new pc.MeshInstance(toMesh(device, geo, !FULL), await mat(kind))], !/^(grass#ground|asphalt|paint)/.test(key));
  }

  // ----- Trees and lamps, drawn many times each -----
  const instanced = (name, mesh, material, list, place) => {
    const data = new Float32Array(list.length * 16);
    list.forEach((it, k) => place(data, k, it));
    const mi = new pc.MeshInstance(mesh, material);
    mi.setInstancing(instBuffer(data, false));
    addRender(name, [mi]);
    return mi;
  };
  const bark = new pc.StandardMaterial();
  bark.diffuseMap = await tex("bark_color");
  if (FULL) bark.normalMap = await tex("bark_normal", false);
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
    const list = TREES.filter((t) => t.kind === kind);
    const at = (data, k, t) => {
      const s = treeSpot(t);
      placeInto(data, k, s.x, s.y, s.z, s.yaw, s.s);
    };
    instanced(`leaves_${kind}`, toMesh(device, treeCards(kind), false), await leafMat(kind === "fir" ? "leaves_fir" : "leaves_broad"), list, at);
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
    // (Shapes made here are already in PlayCanvas's own frame: the arm points +x either way.)
    instanced("lamps", nativeMesh(device, lamp), await mat("lamp"), LAMPS, (data, k, l) => placeInto(data, k, l.x, KERB, l.z, l.face > 0 ? 0 : Math.PI));
  }

  // ----- Cars -----
  const loadCar = (file) => load(file, "container", `${ASSETS}vehicles/${file}.glb${STAMP}`, {}, `${file}.glb`);
  // Look B's car recipe (D): the bumpy-surface pictures go; colour and finish
  // stay. H keeps everything, as look A.
  const seen = new Set();
  const restyle = (m) => {
    if (!m || seen.has(m)) return m;
    seen.add(m);
    if (!FULL) m.normalMap = null;
    if (/glass/i.test(m.name)) {
      m.opacity = Math.min(m.opacity, 0.6);
      m.blendType = pc.BLEND_NORMAL;
    }
    m.update();
    return m;
  };
  const you = (await loadCar(PLAYER_CAR)).resource.instantiateRenderEntity();
  for (const r of you.findComponents("render")) for (const mi of r.meshInstances) restyle(mi.material);
  app.root.addChild(you);

  // The traffic: each kind's parts merged into one shape per material, each
  // drawn once per car of that kind (as the game and look B do).
  const MAX = TRAFFIC_LEVELS[TRAFFIC_LEVELS.length - 1];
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
    const data = new Float32Array(MAX * 16);
    const vb = instBuffer(data, true);
    const parts = [];
    for (const [m, list] of byMat) {
      const mi = new pc.MeshInstance(nativeMesh(device, joinArrays(list)), m);
      mi.setInstancing(vb);
      mi.instancingCount = 0;
      parts.push(mi);
    }
    addRender(`traffic_${kind}`, parts);
    kinds[kind] = { parts, data, vb, cars: [] };
  }
  const setTraffic = (n) => {
    const cars = trafficLayout(n);
    for (const k of Object.values(kinds)) k.cars = [];
    for (const c of cars) kinds[c.kind].cars.push(c);
    for (const k of Object.values(kinds)) for (const p of k.parts) p.instancingCount = k.cars.length;
  };

  // Soft dark patches under cars and trees.
  const blobCanvas = document.createElement("canvas");
  blobCanvas.width = blobCanvas.height = 64;
  {
    const ctx = blobCanvas.getContext("2d");
    const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 32);
    g.addColorStop(0, "rgba(0,0,0,0.75)");
    g.addColorStop(0.55, "rgba(0,0,0,0.45)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
  const blobTex = new pc.Texture(device, { width: 64, height: 64, format: pc.PIXELFORMAT_RGBA8, mipmaps: true });
  blobTex.setSource(blobCanvas);
  const blobMat = new pc.StandardMaterial();
  blobMat.diffuse = new pc.Color(0, 0, 0);
  blobMat.useLighting = false;
  blobMat.useSkybox = false;
  blobMat.opacityMap = blobTex;
  blobMat.opacityMapChannel = "a";
  blobMat.blendType = pc.BLEND_NORMAL;
  blobMat.depthWrite = false;
  blobMat.depthBias = -2;
  blobMat.slopeDepthBias = -2;
  blobMat.update();
  const blobData = new Float32Array((TREES.length + MAX + 1) * 16);
  TREES.forEach((t, k) => placeInto(blobData, k, t.x, (Math.abs(t.x) < 8 ? KERB : 0) + 0.02, t.z, 0, 1, false, 6 * t.s, 6 * t.s));
  const blobVb = instBuffer(blobData, true);
  const blobMi = new pc.MeshInstance(nativeMesh(device, geomArrays(new pc.PlaneGeometry({ halfExtents: new pc.Vec2(0.5, 0.5) }))), blobMat);
  blobMi.setInstancing(blobVb);
  if (!FULL) addRender("blobs", [blobMi], false); // (H has real shadows instead)

  // ----- Panel -----
  // (The release build doesn't count triangles: add up every shape drawn, times its copies.)
  const tris = () => {
    let n = 0;
    for (const r of app.root.findComponents("render")) {
      if (!r.entity.enabled) continue;
      for (const mi of r.meshInstances) {
        const per = (mi.mesh.primitive[0]?.count ?? 0) / 3;
        n += per * (mi.instancingData ? mi.instancingCount : 1);
      }
    }
    return Math.round(n);
  };
  const stats = () => ({ draws: app.stats.drawCalls?.total || app.stats.frame?.primitives || 0, tris: tris(), texMB: device._vram ? Math.round(device._vram.tex / 1048576) : null });
  const hud = createHud({ id, name: NAMES[id], getStats: stats, setTraffic });
  setTraffic(hud.traffic());

  // ----- Every frame -----
  const update = (t) => {
    const p = poseAt(SPEED * t);
    you.setPosition(p.x, 0, -p.z);
    you.setEulerAngles(0, (Math.PI - p.yaw) * DEG, 0);
    const c = cameraAt(t);
    camera.setPosition(c.pos[0], c.pos[1], -c.pos[2]);
    camera.lookAt(c.target[0], c.target[1], -c.target[2]);
    let b = TREES.length;
    const putBlob = (x, z, yaw) => !FULL && placeInto(blobData, b++, x, 0.03, z, yaw, 1, false, 2.5, 5.2);
    putBlob(p.x, p.z, p.yaw);
    for (const k of Object.values(kinds)) {
      k.cars.forEach((car, i) => {
        const q = trafficPose(car, t);
        placeInto(k.data, i, q.x, 0, q.z, q.yaw, 1, true);
        putBlob(q.x, q.z, q.yaw);
      });
      k.vb.setData(k.data);
    }
    if (!FULL) {
      blobMi.instancingCount = b;
      blobVb.setData(blobData);
    }
  };

  update(0);
  app.render();
  document.getElementById("loading")?.remove();
  hud.ready();
  let running = true;
  app.on("update", () => {
    if (!running) return;
    hud.begin();
    update(hud.time());
  });
  app.on("frameend", () => running && hud.end());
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
    update,
    setTraffic,
    stats,
  };
}
