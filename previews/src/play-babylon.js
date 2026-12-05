// Playable preview A: the house and street (play-world.js) in Babylon.js,
// the game's engine, with look A's full recipe (as the game's Medium):
// colour + normal + ARM pictures, 2 shadow cascades, MSAA 4, bloom, ACES,
// colour grading. Drive, get out, walk in, switch things on (play-ui.js).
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
  PointLight,
  HDRCubeTexture,
  Texture,
  DynamicTexture,
  PBRMaterial,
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
import { WORLD, createPlay, createTvPicture } from "./play-ui.js";
import { PLAIN, TEXTURED, GLASS_ALPHA, LIGHT_COLOUR } from "./play-world.js";
import { treeCards, treeSpot, TRUNK } from "./world-geo.js";
import { KERB, TRAFFIC_KINDS, PLAYER_CAR } from "./scene-data.js";
import { trafficLayout, trafficPose } from "./route.js";

const ASSETS = "../assets/";
const STAMP = `?v=${typeof __BUILD__ === "undefined" ? "dev" : __BUILD__}`;
const NAME = "A · Play: Babylon.js (the game's engine)";
const BULB = 14; // indoor light strength when on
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

function toMesh(g, name, scene) {
  const m = new Mesh(name, scene);
  const vd = new VertexData();
  vd.positions = g.p;
  vd.normals = g.n;
  vd.uvs = g.uv;
  vd.indices = g.i;
  vd.applyToMesh(m);
  m.isPickable = false;
  return m;
}
// From the game (car/carModel.js): a model's parts as one mesh, one piece per material.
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

export async function run() {
  const canvas = document.getElementById("view");
  const engine = new Engine(canvas, false, { antialias: false, powerPreference: "high-performance", adaptToDeviceRatio: false });
  engine.setHardwareScalingLevel(1 / Math.min(1.4, window.devicePixelRatio || 1));
  window.addEventListener("resize", () => engine.resize());
  const scene = new Scene(engine);
  scene.skipPointerMovePicking = true;
  scene.clearColor = new Color4(0.62, 0.7, 0.8, 1);
  const camera = new FreeCamera("cam", new Vector3(0, 3, -110), scene);
  camera.minZ = 0.1;
  camera.maxZ = 2000;
  camera.fov = 0.95;

  // ----- Sky, sun, fog (as look A) -----
  const sunJson = await (await fetch(`${ASSETS}sky/sun.json`)).json();
  const env = await new Promise((res, rej) => {
    const t = new HDRCubeTexture(`${ASSETS}sky/sky_2k.hdr`, scene, 512, false, true, false, true, () => res(t), (m) => rej(new Error(m)));
  });
  scene.environmentTexture = env;
  scene.environmentIntensity = 0.9;
  const skybox = scene.createDefaultSkybox(env, true, 1500, 0, false);
  skybox.applyFog = false;
  skybox.infiniteDistance = true;
  const sun = new DirectionalLight("sun", new Vector3(...sunJson.direction).normalize().scale(-1), scene);
  sun.intensity = 4.2;
  sun.diffuse = new Color3(1.0, 0.975, 0.945);
  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogDensity = 0.0011;
  scene.fogColor = new Color3(0.64, 0.71, 0.79);

  // ----- Surfaces -----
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
  const plain = (name, kind) => {
    const [r, g, b, metal, rough] = PLAIN[kind];
    const m = new PBRMaterial(name, scene);
    m.albedoColor = new Color3(r, g, b);
    m.metallic = metal;
    m.roughness = rough;
    return m;
  };
  const mats = new Map();
  const mat = (kind) => {
    if (mats.has(kind)) return mats.get(kind);
    let m;
    if (TEXTURED.has(kind)) {
      // As the game's surfaceMaterial: colour + normal + ARM (ao, roughness, metal).
      m = new PBRMaterial(kind, scene);
      m.albedoTexture = tex(`${kind}_color`);
      m.bumpTexture = tex(`${kind}_normal`, false);
      m.metallicTexture = tex(`${kind}_arm`, false);
      m.useAmbientOcclusionFromMetallicTextureRed = true;
      m.useRoughnessFromMetallicTextureGreen = true;
      m.useMetallnessFromMetallicTextureBlue = true;
      m.metallic = 1;
      m.roughness = 1;
    } else {
      m = plain(kind, kind);
      if (kind === "glass") {
        m.alpha = GLASS_ALPHA;
        m.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
      }
    }
    mats.set(kind, m);
    return m;
  };

  // ----- Street and house -----
  for (const [key, { kind, geo }] of WORLD.geos) toMesh(geo, `w_${key}`, scene).material = mat(kind);

  // ----- Trees and street lamps, drawn many times each -----
  const place = (x, y, z, yaw = 0, s = 1) => Matrix.Compose(new Vector3(s, s, s), Quaternion.RotationYawPitchRoll(yaw, 0, 0), new Vector3(x, y, z));
  const instanced = (mesh, list, matrixOf) => {
    const buf = new Float32Array(list.length * 16);
    list.forEach((it, i) => matrixOf(it).copyToArray(buf, i * 16));
    mesh.thinInstanceSetBuffer("matrix", buf, 16, true);
    mesh.thinInstanceRefreshBoundingInfo(false);
  };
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
  const bark = new PBRMaterial("bark", scene);
  bark.albedoTexture = tex("bark_color");
  bark.bumpTexture = tex("bark_normal", false);
  bark.metallic = 0;
  bark.roughness = 0.9;
  for (const kind of ["broad", "fir"]) {
    const list = WORLD.trees.filter((t) => t.kind === kind);
    const leaves = toMesh(treeCards(kind), `cards_${kind}`, scene);
    leaves.material = leafMat(kind === "fir" ? "leaves_fir" : "leaves_broad");
    const [th, r0, r1] = TRUNK[kind];
    const trunk = MeshBuilder.CreateCylinder(`trunk_${kind}`, { height: th, diameterBottom: r0 * 2, diameterTop: r1 * 2, tessellation: 8 }, scene);
    trunk.bakeTransformIntoVertices(Matrix.Translation(0, th / 2 - 0.3, 0));
    trunk.material = bark;
    for (const m of [trunk, leaves])
      instanced(m, list, (t) => {
        const p = treeSpot(t);
        return place(p.x, p.y, p.z, p.yaw, p.s);
      });
  }
  {
    const pole = MeshBuilder.CreateCylinder("pole", { height: 7, diameterBottom: 0.2, diameterTop: 0.13, tessellation: 10 }, scene);
    pole.position.y = 3.5;
    const arm = MeshBuilder.CreateBox("arm", { width: 1.4, height: 0.1, depth: 0.1 }, scene);
    arm.position.set(0.7, 6.9, 0);
    const head = MeshBuilder.CreateBox("head", { width: 0.7, height: 0.16, depth: 0.32 }, scene);
    head.position.set(1.35, 6.82, 0);
    const lamp = Mesh.MergeMeshes([pole, arm, head], true, true);
    lamp.name = "lamp";
    lamp.material = mat("lamp");
    instanced(lamp, WORLD.lamps, (l) => place(l.x, KERB, l.z, l.face > 0 ? 0 : Math.PI));
  }

  // ----- Doors, lamps and the TV: the things you can work -----
  const doorMeshes = WORLD.doors.map((d) => {
    const m = toMesh(d.geo, `door_${d.id}`, scene);
    m.material = mat("darkwood");
    m.position.set(...d.hinge);
    return { d, m };
  });
  const bulbs = WORLD.lights.map((l) => {
    const shade = plain(`shade_${l.id}`, "shade");
    const fixture = toMesh(l.fixture, `fixture_${l.id}`, scene);
    fixture.material = shade;
    const light = new PointLight(`bulb_${l.id}`, new Vector3(...l.pos), scene);
    light.diffuse = new Color3(...LIGHT_COLOUR);
    light.specular = new Color3(...LIGHT_COLOUR);
    light.range = l.range;
    light.intensity = 0; // (off; kept in the scene so switching never rebuilds a shader)
    return { l, shade, light, on: null };
  });
  const tvPic = createTvPicture();
  const tvTex = new DynamicTexture("tv", tvPic.canvas, scene, false);
  const tvMat = plain("tv", "screen");
  tvMat.emissiveTexture = tvTex;
  tvMat.emissiveColor = new Color3(1, 1, 1);
  toMesh(WORLD.tv.geo, "tv_screen", scene).material = tvMat;

  // ----- Cars -----
  const loadGlb = (file) =>
    ImportMeshAsync(`${ASSETS}vehicles/${file}.glb${STAMP}`, scene, {
      pluginExtension: ".glb",
      pluginOptions: { gltf: { createInstances: false, extensionOptions: { KHR_materials_transmission: { enabled: false } } } },
    });
  const restyle = (m) => {
    if (m instanceof PBRMaterial && /glass/i.test(m.name)) m.alpha = Math.min(m.alpha, 0.6);
    return m;
  };
  const you = new TransformNode("you", scene);
  {
    const res = await loadGlb(PLAYER_CAR);
    res.meshes[0].parent = you;
    for (const m of res.meshes) {
      if (m.getTotalVertices() === 0) continue;
      m.material = restyle(m.material);
      m.isPickable = false;
    }
  }
  // Traffic: the southbound lane and the parked cars (your lane stays clear).
  const cars = trafficLayout(20).filter((c) => c.lane !== "nb");
  const kinds = {};
  for (const kind of TRAFFIC_KINDS) {
    const res = await loadGlb(`${kind}_lod`);
    const parts = res.meshes.filter((m) => m.getTotalVertices() > 0);
    for (const m of parts) m.material = restyle(m.material);
    const mesh = mergeParts(parts);
    for (const n of [...res.meshes, ...res.transformNodes]) if (n !== mesh) n.dispose(false, false);
    mesh.name = `traffic_${kind}`;
    mesh.isPickable = false;
    const mine = cars.filter((c) => c.kind === kind);
    const buf = new Float32Array(Math.max(1, mine.length) * 16);
    mesh.thinInstanceSetBuffer("matrix", buf, 16, false);
    mesh.thinInstanceCount = mine.length;
    mesh.alwaysSelectAsActiveMesh = true;
    kinds[kind] = { mesh, buf, cars: mine };
  }

  // ----- Shadows and effects (as the game's Medium) -----
  sun.shadowMinZ = 0;
  sun.shadowMaxZ = 600;
  const csm = new CascadedShadowGenerator(1024, sun, false, camera);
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
    if (m === skybox || m.getTotalVertices() === 0) continue;
    m.receiveShadows = true;
    // (Flat ground only catches shadows; glass, lamp shades and the screen let light through.)
    if (/^w_(grass#ground|asphalt|paint|pavers#(drive|path|pwgap)|wood|tile|rug|glass)/.test(m.name) || /^(fixture|tv_)/.test(m.name)) continue;
    csm.addShadowCaster(m, false);
  }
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

  // ----- Each frame: copy the game's state onto the scene -----
  const tmpQ = new Quaternion();
  const tmpM = new Matrix();
  const one = new Vector3(1, 1, 1);
  const pos = new Vector3();
  const camTarget = new Vector3();
  const apply = (game) => {
    const { S } = game;
    you.position.set(S.car.x, S.car.y, S.car.z);
    you.rotation.y = S.car.yaw;
    for (const { d, m } of doorMeshes) m.rotation.y = game.doorYaw(d);
    for (const b of bulbs) {
      const on = S.light[b.l.id];
      if (on === b.on) continue;
      b.on = on;
      b.light.intensity = on ? BULB * b.l.power : 0;
      b.shade.emissiveColor = on ? new Color3(...LIGHT_COLOUR).scale(3) : Color3.Black();
    }
    if (tvPic.update(S.clock, S.tv)) tvTex.update();
    for (const k of Object.values(kinds)) {
      k.cars.forEach((car, i) => {
        const q = trafficPose(car, S.clock);
        Quaternion.RotationYawPitchRollToRef(q.yaw, 0, 0, tmpQ);
        pos.set(q.x, 0, q.z);
        Matrix.ComposeToRef(one, tmpQ, pos, tmpM);
        tmpM.copyToArray(k.buf, i * 16);
      });
      k.mesh.thinInstanceBufferUpdated("matrix");
    }
    camera.position.set(...S.cam.pos);
    camTarget.set(...S.cam.target);
    camera.setTarget(camTarget);
  };

  const inst = new SceneInstrumentation(scene);
  const stats = () => ({ draws: inst.drawCallsCounter.current, tris: Math.round(scene.getActiveIndices() / 3), texMB: null });
  const play = createPlay({ id: "pa", name: NAME, canvas, getStats: stats, apply });
  apply(play.game);
  await scene.whenReadyAsync();
  document.getElementById("loading")?.remove();
  play.ready();
  window.__preview = { stop: () => engine.stopRenderLoop(), render: () => scene.render(), gl: engine._gl, size: () => [engine.getRenderWidth(), engine.getRenderHeight()], update: play.at, setTraffic() {}, stats, game: play.game };
  engine.runRenderLoop(() => {
    play.frame();
    scene.render();
    play.done();
  });
}
