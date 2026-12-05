// Previews A, B, E and F: the shared test scene (scene-data.js) drawn four
// ways in Babylon.js, the game's own engine (docs/preview-plan.md).
//   A  the game today: Medium settings, as main.js sets them up
//   B  realistic but light: no shadow map, no post effects, merged and frozen
//   E  low-poly: flat colours, faceted shapes, no textures on the world
//   F  cartoon: banded (toon) light, bold colours, outline on your car
import {
  Engine,
  Scene,
  Color3,
  Color4,
  Vector3,
  Matrix,
  Quaternion,
  Mesh,
  MeshBuilder,
  VertexData,
  VertexBuffer,
  TransformNode,
  FreeCamera,
  DirectionalLight,
  HemisphericLight,
  HDRCubeTexture,
  Texture,
  DynamicTexture,
  PBRMaterial,
  StandardMaterial,
  CascadedShadowGenerator,
  ShadowGenerator,
  DefaultRenderingPipeline,
  ImageProcessingConfiguration,
  ColorCurves,
  SceneInstrumentation,
  KhronosTextureContainer2,
  ImportMeshAsync,
} from "@babylonjs/core";
import "@babylonjs/loaders/glTF";
import { CellMaterial } from "@babylonjs/materials/cell/cellMaterial.js";
import { TREES, LAMPS, KERB, TRAFFIC_KINDS, PLAYER_CAR, TRAFFIC_LEVELS } from "./scene-data.js";
import { buildStreet, treeCards, treeSpot, TRUNK, TILE } from "./world-geo.js";
import { poseAt, cameraAt, SPEED, trafficLayout, trafficPose } from "./route.js";
import { createHud } from "./hud.js";

const ASSETS = "../assets/";
const STAMP = `?v=${typeof __BUILD__ === "undefined" ? "dev" : __BUILD__}`;

// (The KTX2 unpacking code ships with the game, as in main.js.)
const KTX2 = `${ASSETS}ktx2/`;
Object.assign(KhronosTextureContainer2.URLConfig, {
  jsDecoderModule: `${KTX2}babylon.ktx2Decoder.js`,
  wasmUASTCToASTC: `${KTX2}uastc_astc.wasm`,
  wasmUASTCToBC7: `${KTX2}uastc_bc7.wasm`,
  wasmUASTCToRGBA_UNORM: `${KTX2}uastc_rgba8_unorm_v2.wasm`,
  wasmUASTCToRGBA_SRGB: `${KTX2}uastc_rgba8_srgb_v2.wasm`,
  wasmUASTCToR8_UNORM: `${KTX2}uastc_r8_unorm.wasm`,
  wasmUASTCToRG8_UNORM: `${KTX2}uastc_rg8_unorm.wasm`,
  jsMSCTranscoder: `${KTX2}msc_basis_transcoder.js`,
  wasmMSCTranscoder: `${KTX2}msc_basis_transcoder.wasm`,
  wasmZSTDDecoder: `${KTX2}zstddec.wasm`,
});

export const STYLES = {
  a: { name: "A · The game today", look: "full", shadows: "map", post: true, sky: "hdr", merge: false, player: "full", trees: "cards", aa: false },
  b: { name: "B · Realistic, light", look: "colour", shadows: "blob", post: false, sky: "hdr", merge: true, player: "full", trees: "cards", aa: true },
  e: { name: "E · Low-poly", look: "flat", shadows: "blob", post: false, sky: "gradient", merge: true, player: "lod", trees: "lowpoly", aa: true },
  f: { name: "F · Cartoon", look: "toon", shadows: "blob", post: false, sky: "gradient", merge: true, player: "lod", trees: "lowpoly", aa: true, outline: true },
};

// Plain colours for the low-poly (E) and cartoon (F) looks: [E, F].
const FLAT = {
  asphalt: [[0.25, 0.26, 0.28], [0.3, 0.32, 0.4]],
  pavers: [[0.62, 0.6, 0.56], [0.78, 0.74, 0.66]],
  grass: [[0.36, 0.55, 0.25], [0.42, 0.78, 0.3]],
  brick: [[0.62, 0.32, 0.24], [0.86, 0.38, 0.26]],
  plaster: [[0.88, 0.84, 0.74], [0.98, 0.92, 0.72]],
  sandstone: [[0.8, 0.68, 0.48], [0.95, 0.75, 0.42]],
  roof: [[0.3, 0.3, 0.33], [0.35, 0.33, 0.45]],
  window: [[0.24, 0.33, 0.42], [0.35, 0.6, 0.85]],
  paint: [[0.95, 0.95, 0.92], [1, 1, 1]],
  lamp: [[0.2, 0.21, 0.23], [0.22, 0.24, 0.3]],
  bark: [[0.38, 0.27, 0.18], [0.5, 0.32, 0.2]],
  leaves: [[0.29, 0.5, 0.2], [0.3, 0.72, 0.25]],
  fir: [[0.16, 0.36, 0.2], [0.14, 0.52, 0.32]],
};
// The cartoon look paints each building one of these bright colours.
const TOON_WALLS = [[0.98, 0.62, 0.55], [0.55, 0.78, 0.98], [1, 0.86, 0.45], [0.62, 0.9, 0.7], [0.88, 0.7, 0.98], [0.98, 0.95, 0.85]];
// Texture sets and how many metres one copy of the picture covers.
const SURFACES = Object.fromEntries(Object.entries(TILE).map(([k, t]) => [k, [k, t]]));

// A shape from world-geo.js as a Babylon mesh.
function toMesh(g, name, scene, colours) {
  const m = new Mesh(name, scene);
  const vd = new VertexData();
  vd.positions = g.p;
  vd.normals = g.n;
  vd.uvs = g.uv;
  if (colours) vd.colors = g.c;
  vd.indices = g.i;
  vd.applyToMesh(m);
  m.isPickable = false;
  return m;
}

// From the game (car/carModel.js): merge a model's parts into one mesh, one
// piece per material, so it can be drawn many times in one go.
function mergeParts(parts) {
  const kinds = new Set();
  for (const m of parts) for (const k of m.getVerticesDataKinds()) kinds.add(k);
  for (const m of parts)
    for (const k of kinds) {
      if (m.isVerticesDataPresent(k)) continue;
      const stride = VertexBuffer.DeduceStride(k);
      m.setVerticesData(k, new Float32Array(m.getTotalVertices() * stride), false, stride);
    }
  const mirrored = parts[0].computeWorldMatrix(true).determinant() < 0;
  const merged = Mesh.MergeMeshes(parts, false, true, undefined, true, true);
  if (parts.length === 1 && mirrored) merged.flipFaces(false);
  return merged;
}

// ---------------- The run ----------------
export async function run(id) {
  const S = STYLES[id];
  const fl = id === "f" ? 1 : 0; // which FLAT colour
  const canvas = document.getElementById("view");
  const engine = new Engine(canvas, S.aa, { stencil: !!S.outline, antialias: S.aa, powerPreference: "high-performance", adaptToDeviceRatio: false, preserveDrawingBuffer: false });
  // Same pixel count for every preview: Medium's 1.4 pixels per point, as in the game.
  engine.setHardwareScalingLevel(1 / Math.min(1.4, window.devicePixelRatio || 1));
  window.addEventListener("resize", () => engine.resize());
  const scene = new Scene(engine);
  scene.skipPointerMovePicking = true;
  scene.clearColor = new Color4(0.62, 0.7, 0.8, 1);
  const camera = new FreeCamera("cam", new Vector3(0, 3, -210), scene);
  camera.minZ = 0.3;
  camera.maxZ = 2000;
  camera.fov = 0.9;

  // ----- Light and sky -----
  let sunDir = new Vector3(-0.45, -0.75, 0.48).normalize();
  let sun;
  if (S.sky === "hdr") {
    const sunJson = await (await fetch(`${ASSETS}sky/sun.json`)).json();
    sunDir = new Vector3(...sunJson.direction).normalize().scale(-1);
    const env = await new Promise((res, rej) => {
      const t = new HDRCubeTexture(`${ASSETS}sky/sky_2k.hdr`, scene, 512, false, true, false, true, () => res(t), (m) => rej(new Error(m)));
    });
    scene.environmentTexture = env;
    scene.environmentIntensity = 0.9;
    const skybox = scene.createDefaultSkybox(env, true, 1500, 0, false);
    skybox.applyFog = false;
    skybox.infiniteDistance = true;
    skybox.isPickable = false;
    sun = new DirectionalLight("sun", sunDir, scene);
    sun.intensity = 4.2;
    sun.diffuse = new Color3(1.0, 0.975, 0.945);
    scene.fogMode = Scene.FOGMODE_EXP2;
    scene.fogDensity = 0.0011;
    scene.fogColor = new Color3(0.64, 0.71, 0.79);
  } else {
    sun = new DirectionalLight("sun", sunDir, scene);
    sun.intensity = fl ? 0.8 : 0.95;
    sun.diffuse = new Color3(1, 0.97, 0.9);
    sun.specular = new Color3(0.2, 0.2, 0.2);
    const hemi = new HemisphericLight("sky", new Vector3(0, 1, 0), scene);
    hemi.intensity = fl ? 0.85 : 0.6;
    hemi.diffuse = new Color3(0.8, 0.88, 1);
    hemi.groundColor = new Color3(0.42, 0.4, 0.36);
    hemi.specular = Color3.Black();
    const horizon = fl ? [0.78, 0.9, 1] : [0.74, 0.82, 0.9];
    const top = fl ? [0.3, 0.6, 0.98] : [0.4, 0.6, 0.85];
    scene.fogMode = Scene.FOGMODE_LINEAR;
    scene.fogStart = 180;
    scene.fogEnd = 700;
    scene.fogColor = new Color3(...horizon);
    scene.clearColor = new Color4(...horizon, 1);
    // A sky dome painted top to bottom.
    const tex = new DynamicTexture("skyGrad", { width: 4, height: 256 }, scene, false);
    const ctx = tex.getContext();
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    const css = (c) => `rgb(${c.map((v) => Math.round(v * 255)).join(",")})`;
    g.addColorStop(0, css(top));
    g.addColorStop(0.5, css(horizon));
    g.addColorStop(1, css(horizon));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 4, 256);
    tex.update();
    const dome = MeshBuilder.CreateSphere("dome", { diameter: 1600, segments: 12, sideOrientation: Mesh.BACKSIDE }, scene);
    const dm = new StandardMaterial("domeMat", scene);
    dm.emissiveTexture = tex;
    dm.disableLighting = true;
    dm.fogEnabled = false;
    dome.material = dm;
    dome.infiniteDistance = true;
    dome.applyFog = false;
    dome.isPickable = false;
  }

  // ----- Materials -----
  const texCache = new Map();
  const tex = (file, gamma = true, alpha = false) => {
    const key = file + gamma;
    if (!texCache.has(key)) {
      const t = new Texture(`${ASSETS}textures/${file}.ktx2`, scene, false, true, Texture.TRILINEAR_SAMPLINGMODE);
      t.gammaSpace = gamma;
      t.anisotropicFilteringLevel = 4;
      t.hasAlpha = alpha;
      texCache.set(key, t);
    }
    return texCache.get(key);
  };
  const mats = new Map();
  const flatMat = (name, rgb) => {
    if (S.look === "toon") {
      const m = new CellMaterial(name, scene);
      m.diffuseColor = new Color3(...rgb);
      m.computeHighLevel = true;
      return m;
    }
    const m = new StandardMaterial(name, scene);
    m.diffuseColor = new Color3(...rgb);
    m.specularColor = new Color3(0.04, 0.04, 0.04);
    return m;
  };
  // A world material by kind.
  const mat = (kind) => {
    if (mats.has(kind)) return mats.get(kind);
    let m;
    if (/^toon\d/.test(kind)) {
      m = flatMat(kind, TOON_WALLS[+kind.slice(4)]);
    } else if (S.look === "flat" || S.look === "toon") {
      m = flatMat(kind, FLAT[kind][fl]);
      if (kind === "window" && S.look === "flat") m.specularColor = new Color3(0.5, 0.5, 0.5);
    } else if (SURFACES[kind]) {
      const set = SURFACES[kind][0];
      m = new PBRMaterial(kind, scene);
      m.albedoTexture = tex(`${set}_color`);
      if (S.look === "full") {
        // As the game's surfaceMaterial: colour + normal + ARM (ao, roughness, metal).
        m.bumpTexture = tex(`${set}_normal`, false);
        m.metallicTexture = tex(`${set}_arm`, false);
        m.useAmbientOcclusionFromMetallicTextureRed = true;
        m.useRoughnessFromMetallicTextureGreen = true;
        m.useMetallnessFromMetallicTextureBlue = true;
        m.metallic = 1;
        m.roughness = 1;
      } else {
        m.metallic = 0;
        m.roughness = 0.9;
      }
    } else {
      m = new PBRMaterial(kind, scene);
      const c = { roof: [0.16, 0.16, 0.18], window: [0.05, 0.07, 0.09], paint: [0.85, 0.85, 0.82], lamp: [0.12, 0.13, 0.14] }[kind];
      m.albedoColor = new Color3(...c);
      m.metallic = kind === "lamp" ? 0.6 : 0;
      m.roughness = kind === "window" ? 0.08 : kind === "lamp" ? 0.4 : 0.8;
    }
    mats.set(kind, m);
    return m;
  };

  // ----- The street (world-geo.js) -----
  const statics = [];
  const street = buildStreet({ merge: S.merge, wallKind: (b, k) => (S.look === "toon" ? `toon${k % TOON_WALLS.length}` : b.kind) });
  for (const [key, { kind, geo }] of street) {
    // (Vertex colours carry the darkening at the foot of walls; A has real shadows instead.)
    const m = toMesh(geo, `w_${key}`, scene, S.shadows !== "map");
    m.material = mat(kind);
    statics.push(m);
  }

  // ----- Trees and lamps (one model each, drawn many times) -----
  const instanced = (mesh, list, matrixOf) => {
    const buf = new Float32Array(list.length * 16);
    list.forEach((it, i) => matrixOf(it).copyToArray(buf, i * 16));
    mesh.thinInstanceSetBuffer("matrix", buf, 16, true);
    mesh.thinInstanceRefreshBoundingInfo(false);
    statics.push(mesh);
    return mesh;
  };
  const place = (x, y, z, yaw = 0, s = 1) => Matrix.Compose(new Vector3(s, s, s), Quaternion.RotationYawPitchRoll(yaw, 0, 0), new Vector3(x, y, z));
  const treeModels = {};
  if (S.trees === "cards") {
    // Leaf cards round a trunk, like the game's trees (world/nature.js).
    const leafMat = (file) => {
      const m = new PBRMaterial(`leaves_${file}`, scene);
      m.albedoTexture = tex(file, true, true);
      m.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATEST;
      m.alphaCutOff = 0.45;
      m.backFaceCulling = false;
      m.twoSidedLighting = true;
      m.metallic = 0;
      m.roughness = 0.85;
      return m;
    };
    const barkMat = new PBRMaterial("bark", scene);
    barkMat.albedoTexture = tex("bark_color");
    if (S.look === "full") barkMat.bumpTexture = tex("bark_normal", false);
    barkMat.metallic = 0;
    barkMat.roughness = 0.9;
    const cards = (kind) => {
      const leaves = toMesh(treeCards(kind), `cards_${kind}`, scene, false);
      leaves.material = leafMat(kind === "fir" ? "leaves_fir" : "leaves_broad");
      const [th, r0, r1] = TRUNK[kind];
      const trunk = MeshBuilder.CreateCylinder(`trunk_${kind}`, { height: th, diameterBottom: r0 * 2, diameterTop: r1 * 2, tessellation: 8 }, scene);
      trunk.bakeTransformIntoVertices(Matrix.Translation(0, th / 2 - 0.3, 0));
      trunk.material = barkMat;
      return [trunk, leaves];
    };
    treeModels.broad = cards("broad");
    treeModels.fir = cards("fir");
  } else {
    // Low-poly: a faceted ball or two of leaves on a six-sided trunk; firs are stacked cones.
    const low = (kind) => {
      const parts = [];
      const trunk = MeshBuilder.CreateCylinder("t", { height: kind === "fir" ? 3 : 3.6, diameterBottom: 0.55, diameterTop: 0.35, tessellation: 6 }, scene);
      trunk.position.y = kind === "fir" ? 1.5 : 1.8;
      trunk.material = mat("bark");
      parts.push(trunk);
      if (kind === "fir") {
        for (const [y, d, h] of [[3.2, 4.6, 4], [5.6, 3.4, 3.4], [7.6, 2.2, 2.8]]) {
          const c = MeshBuilder.CreateCylinder("c", { height: h, diameterBottom: d, diameterTop: 0, tessellation: 7 }, scene);
          c.position.y = y;
          c.material = mat("fir");
          parts.push(c);
        }
      } else {
        for (const [x, y, z, rr] of [[0, 5.4, 0, 2.9], [1.3, 4.6, 0.7, 1.9], [-1.1, 4.8, -0.9, 2.0], [0.2, 6.9, -0.3, 1.8]]) {
          const b = MeshBuilder.CreateIcoSphere("b", { radius: rr, subdivisions: 1 }, scene);
          b.position.set(x, y, z);
          b.material = mat("leaves");
          parts.push(b);
        }
      }
      const m = Mesh.MergeMeshes(parts, true, true, undefined, false, true);
      m.convertToFlatShadedMesh();
      m.name = `tree_${kind}`;
      return [m];
    };
    treeModels.broad = low("broad");
    treeModels.fir = low("fir");
  }
  for (const kind of ["broad", "fir"]) {
    const list = TREES.filter((t) => t.kind === kind);
    for (const m of treeModels[kind]) instanced(m, list, (t) => {
      const p = treeSpot(t);
      return place(p.x, p.y, p.z, p.yaw, p.s);
    });
  }
  // Street lamps: a pole, an arm and a head.
  {
    const pole = MeshBuilder.CreateCylinder("pole", { height: 7, diameterBottom: 0.2, diameterTop: 0.13, tessellation: S.trees === "cards" ? 10 : 6 }, scene);
    pole.position.y = 3.5;
    const arm = MeshBuilder.CreateBox("arm", { width: 1.4, height: 0.1, depth: 0.1 }, scene);
    arm.position.set(0.7, 6.9, 0);
    const head = MeshBuilder.CreateBox("head", { width: 0.7, height: 0.16, depth: 0.32 }, scene);
    head.position.set(1.35, 6.82, 0);
    const lamp = Mesh.MergeMeshes([pole, arm, head], true, true);
    lamp.name = "lamp";
    lamp.material = mat("lamp");
    instanced(lamp, LAMPS, (l) => place(l.x, KERB, l.z, l.face > 0 ? 0 : Math.PI));
  }

  // ----- Cars -----
  const loadGlb = async (file) => {
    const res = await ImportMeshAsync(`${ASSETS}vehicles/${file}.glb${STAMP}`, scene, {
      pluginExtension: ".glb",
      pluginOptions: { gltf: { createInstances: false, extensionOptions: { KHR_materials_transmission: { enabled: false } } } },
    });
    return res;
  };
  // Swap a car's materials for this look.
  const carMats = new Map();
  const restyle = (m) => {
    if (!m || !(m instanceof PBRMaterial)) return m;
    if (carMats.has(m)) return carMats.get(m);
    let out = m;
    const glass = /glass/i.test(m.name);
    if (S.look === "colour") {
      // (The colour and finish pictures stay; the bumpy-surface one goes.)
      m.bumpTexture = null;
    } else if (S.look === "flat" || S.look === "toon") {
      if (glass) {
        out = flatMat(`${m.name}_g`, fl ? [0.2, 0.32, 0.5] : [0.08, 0.11, 0.15]);
        out.alpha = 0.75;
      } else {
        out = flatMat(`${m.name}_f`, [m.albedoColor.r, m.albedoColor.g, m.albedoColor.b].map((v) => Math.pow(v, 1 / 2.2)));
        if (m.albedoTexture) out.diffuseTexture = m.albedoTexture;
      }
    }
    if (glass && S.look !== "flat" && S.look !== "toon") m.alpha = Math.min(m.alpha, 0.6);
    carMats.set(m, out);
    return out;
  };
  // Your car.
  const you = new TransformNode("you", scene);
  const youParts = [];
  {
    const res = await loadGlb(S.player === "full" ? PLAYER_CAR : `${PLAYER_CAR}_lod`);
    res.meshes[0].parent = you;
    for (const m of res.meshes) {
      if (m.getTotalVertices() === 0) continue;
      m.material = restyle(m.material);
      m.isPickable = false;
      youParts.push(m);
    }
    if (S.look === "flat") for (const m of youParts) m.convertToFlatShadedMesh();
    if (S.outline) {
      for (const m of youParts) {
        m.renderOutline = true;
        m.outlineWidth = 0.02;
        m.outlineColor = new Color3(0.05, 0.05, 0.08);
      }
    }
  }
  // The traffic: each kind merged into one mesh and drawn once per car of that kind.
  const MAX = TRAFFIC_LEVELS[TRAFFIC_LEVELS.length - 1];
  const kinds = {};
  for (const kind of TRAFFIC_KINDS) {
    const res = await loadGlb(`${kind}_lod`);
    const parts = res.meshes.filter((m) => m.getTotalVertices() > 0);
    for (const m of parts) m.material = restyle(m.material);
    const mesh = mergeParts(parts);
    for (const n of [...res.meshes, ...res.transformNodes]) if (n !== mesh) n.dispose(false, false);
    mesh.name = `traffic_${kind}`;
    mesh.isPickable = false;
    if (S.look === "flat") mesh.convertToFlatShadedMesh();
    const buf = new Float32Array(MAX * 16);
    mesh.thinInstanceSetBuffer("matrix", buf, 16, false);
    mesh.alwaysSelectAsActiveMesh = true; // (the cars move every frame; skip the bounds check)
    kinds[kind] = { mesh, buf, cars: [] };
  }
  let cars = [];
  const setTraffic = (n) => {
    cars = trafficLayout(n);
    for (const k of Object.values(kinds)) k.cars = [];
    for (const c of cars) kinds[c.kind].cars.push(c);
    for (const k of Object.values(kinds)) k.mesh.thinInstanceCount = k.cars.length;
  };

  // Soft dark patches under cars and trees (B, E, F): a stand-in for real shadows.
  let blobs = null;
  if (S.shadows === "blob") {
    const t = new DynamicTexture("blobTex", 64, scene, true);
    const ctx = t.getContext();
    const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 32);
    g.addColorStop(0, "rgba(0,0,0,0.75)");
    g.addColorStop(0.55, "rgba(0,0,0,0.45)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.clearRect(0, 0, 64, 64);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    t.hasAlpha = true;
    t.update();
    const bm = new StandardMaterial("blob", scene);
    bm.diffuseTexture = t;
    bm.useAlphaFromDiffuseTexture = true;
    bm.disableLighting = true;
    bm.emissiveColor = Color3.Black();
    bm.diffuseColor = Color3.Black();
    bm.zOffset = -2;
    const mesh = MeshBuilder.CreateGround("blobs", { width: 1, height: 1 }, scene);
    mesh.material = bm;
    mesh.isPickable = false;
    mesh.alwaysSelectAsActiveMesh = true;
    const n = TREES.length + MAX + 1;
    const buf = new Float32Array(n * 16);
    TREES.forEach((tr, i) => Matrix.Compose(new Vector3(6 * tr.s, 1, 6 * tr.s), Quaternion.Identity(), new Vector3(tr.x, (Math.abs(tr.x) < 8 ? KERB : 0) + 0.02, tr.z)).copyToArray(buf, i * 16));
    mesh.thinInstanceSetBuffer("matrix", buf, 16, false);
    blobs = { mesh, buf };
  }

  // ----- Shadows and effects for A (as the game's Medium) -----
  let csm = null;
  if (S.shadows === "map") {
    sun.shadowMinZ = 0;
    sun.shadowMaxZ = 600;
    csm = new CascadedShadowGenerator(1024, sun, false, camera);
    csm.numCascades = 2;
    csm.shadowMaxZ = 100;
    csm.lambda = 0.8;
    csm.stabilizeCascades = true;
    csm.cascadeBlendPercentage = 0.08;
    csm.usePercentageCloserFiltering = true;
    csm.filteringQuality = ShadowGenerator.QUALITY_MEDIUM;
    csm.bias = 0.0015;
    csm.normalBias = 0.015;
    csm.depthClamp = true;
    csm.darkness = 0;
    for (const m of scene.meshes) {
      if (m.name === "w_grass#ground" || /^w_(asphalt|paint)/.test(m.name) || m.name === "hdrSkyBox") {
        m.receiveShadows = true;
        continue;
      }
      if (m.getTotalVertices() > 0 && m.isEnabled()) {
        csm.addShadowCaster(m, false);
        m.receiveShadows = true;
      }
    }
  }
  if (S.post) {
    const pipeline = new DefaultRenderingPipeline("post", true, scene, [camera]);
    const ip = pipeline.imageProcessing;
    ip.toneMappingEnabled = true;
    ip.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
    ip.exposure = 1.05;
    ip.contrast = 1.12;
    ip.vignetteEnabled = true;
    ip.vignetteWeight = 1.6;
    ip.vignetteStretch = 0.4;
    ip.colorCurvesEnabled = true;
    const curves = new ColorCurves();
    curves.globalSaturation = 6;
    ip.colorCurves = curves;
    pipeline.bloomThreshold = 0.92;
    pipeline.bloomWeight = 0.22;
    pipeline.bloomKernel = 48;
    pipeline.bloomScale = 0.5;
    pipeline.samples = 4;
    pipeline.bloomEnabled = true;
  } else if (S.sky === "hdr") {
    // B: the same colour grading, done inside each surface's own drawing (no extra pass).
    const ip = scene.imageProcessingConfiguration;
    ip.toneMappingEnabled = true;
    ip.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
    ip.exposure = 1.05;
    ip.contrast = 1.12;
  }

  // The cartoon look's ink lines round buildings, trees, lamps and cars.
  if (S.outline) {
    const ink = new Color3(0.08, 0.08, 0.12);
    const outline = (m, w) => {
      m.renderOutline = true;
      m.outlineWidth = w;
      m.outlineColor = ink;
    };
    for (const m of statics) if (!/^w_(grass|asphalt|pavers|paint)/.test(m.name)) outline(m, /^w_window/.test(m.name) ? 0.03 : 0.07);
    for (const k of Object.values(kinds)) outline(k.mesh, 0.025);
  }

  // Static things never move: work their positions out once (B, E, F).
  if (S.merge) {
    for (const m of statics) m.freezeWorldMatrix();
    for (const m of scene.materials) if (!/blob/.test(m.name)) m.freeze?.();
  }

  // ----- Stats for the panel -----
  const inst = new SceneInstrumentation(scene);
  inst.captureFrameTime = false;
  const texMB = () => {
    let bytes = 0;
    for (const t of engine.getLoadedTexturesCache()) {
      const per = t._compression || /\.ktx2/.test(t.url ?? "") ? 1 : 4;
      bytes += (t.width || 0) * (t.height || 0) * per * (t.isCube ? 6 : 1) * (t.generateMipMaps ? 1.33 : 1);
    }
    return bytes / 1048576;
  };
  const hud = createHud({
    id,
    name: S.name,
    getStats: () => ({ draws: inst.drawCallsCounter.current, tris: Math.round(scene.getActiveIndices() / 3), texMB: texMB() }),
    setTraffic,
  });
  setTraffic(hud.traffic());

  // ----- Every frame -----
  const tmpQ = new Quaternion();
  const tmpM = new Matrix();
  const one = new Vector3(1, 1, 1);
  const pos = new Vector3();
  const blobScale = new Vector3(2.5, 1, 5.2);
  const camPos = new Vector3();
  const camTarget = new Vector3();
  const update = (t) => {
    const s = SPEED * t;
    const p = poseAt(s);
    you.position.set(p.x, 0, p.z);
    you.rotation.y = p.yaw;
    const c = cameraAt(t);
    camPos.set(...c.pos);
    camTarget.set(...c.target);
    camera.position.copyFrom(camPos);
    camera.setTarget(camTarget);
    let b = TREES.length;
    const putBlob = (x, z, yaw) => {
      if (!blobs) return;
      Quaternion.RotationYawPitchRollToRef(yaw, 0, 0, tmpQ);
      pos.set(x, 0.03, z);
      Matrix.ComposeToRef(blobScale, tmpQ, pos, tmpM);
      tmpM.copyToArray(blobs.buf, b++ * 16);
    };
    putBlob(p.x, p.z, p.yaw);
    for (const k of Object.values(kinds)) {
      k.cars.forEach((car, i) => {
        const q = trafficPose(car, t);
        Quaternion.RotationYawPitchRollToRef(q.yaw, 0, 0, tmpQ);
        pos.set(q.x, 0, q.z);
        Matrix.ComposeToRef(one, tmpQ, pos, tmpM);
        tmpM.copyToArray(k.buf, i * 16);
        putBlob(q.x, q.z, q.yaw);
      });
      k.mesh.thinInstanceBufferUpdated("matrix");
    }
    if (blobs) {
      blobs.mesh.thinInstanceCount = b;
      blobs.mesh.thinInstanceBufferUpdated("matrix");
    }
  };

  update(0);
  await scene.whenReadyAsync();
  document.getElementById("loading")?.remove();
  hud.ready();
  // (For the PC test script: drive the scene by hand.)
  window.__preview = { stop: () => engine.stopRenderLoop(), render: () => scene.render(), gl: engine._gl, size: () => [engine.getRenderWidth(), engine.getRenderHeight()], scene, engine, update, setTraffic, stats: () => ({ draws: inst.drawCallsCounter.current, tris: Math.round(scene.getActiveIndices() / 3), texMB: Math.round(texMB()) }) };
  engine.runRenderLoop(() => {
    hud.begin();
    update(hud.time());
    scene.render();
    hud.end();
  });
}
