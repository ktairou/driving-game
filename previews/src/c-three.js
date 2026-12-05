// Previews C and G in three.js instead of Babylon.js, to answer "is another
// engine faster?" with a fair test (docs/preview-plan.md). Same street
// (world-geo.js), same cars, same route.
//   C  look B's recipe ("realistic, light"): no shadow map, no post effects,
//      colour pictures only on the world, soft dark patches under cars and
//      trees, everything static merged.
//   G  look A's recipe ("the game today", full realistic): colour + normal +
//      ARM pictures, 2 shadow cascades, MSAA 4, bloom and colour grading,
//      the street left unmerged as the game has it.
//
// three.js is right-handed: the shared data is left-handed, so z is negated
// on the way in (see world-geo.js), and turns about y change sign.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { CSM } from "three/addons/csm/CSM.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { TREES, LAMPS, KERB, TRAFFIC_KINDS, PLAYER_CAR, TRAFFIC_LEVELS } from "./scene-data.js";
import { buildStreet, treeCards, treeSpot, TRUNK } from "./world-geo.js";
import { poseAt, cameraAt, SPEED, trafficLayout, trafficPose } from "./route.js";
import { createHud } from "./hud.js";

const ASSETS = "../assets/";
const STAMP = `?v=${typeof __BUILD__ === "undefined" ? "dev" : __BUILD__}`;
const NAMES = { c: "C · Realistic, light (three.js)", g: "G · Full realistic (three.js)" };
const lin = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.LinearSRGBColorSpace);

// G's colour grading in one pass, after tone mapping (as Babylon's image
// processing in look A: contrast 1.12, a little more colour, a soft vignette).
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, contrast: { value: 1.12 }, saturation: { value: 1.06 }, vignette: { value: 0.4 } },
  vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
  fragmentShader: `uniform sampler2D tDiffuse; uniform float contrast; uniform float saturation; uniform float vignette; varying vec2 vUv;
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      c = (c - 0.5) * contrast + 0.5;
      c = mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, saturation);
      vec2 d = vUv - 0.5;
      c *= clamp(1.0 - dot(d, d) * vignette, 0.0, 1.0);
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
    }`,
};

// A shape from world-geo.js as a three.js geometry (z flipped).
function toGeometry(g, colours) {
  const geo = new THREE.BufferGeometry();
  const p = Float32Array.from(g.p);
  const n = Float32Array.from(g.n);
  for (let i = 2; i < p.length; i += 3) {
    p[i] = -p[i];
    n[i] = -n[i];
  }
  geo.setAttribute("position", new THREE.BufferAttribute(p, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(n, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(Float32Array.from(g.uv), 2));
  if (colours) {
    const c = new Float32Array((g.c.length / 4) * 3);
    for (let i = 0, j = 0; i < g.c.length; i += 4, j += 3) c.set([g.c[i], g.c[i + 1], g.c[i + 2]], j);
    geo.setAttribute("color", new THREE.BufferAttribute(c, 3));
  }
  geo.setIndex(new THREE.BufferAttribute(g.p.length / 3 > 65535 ? Uint32Array.from(g.i) : Uint16Array.from(g.i), 1));
  return geo;
}

// A matrix for something placed at shared-data (x, y, z) turned by shared yaw.
// `model`: a glTF car (faces +z in its own file) rather than a shape from
// world-geo.js (built in the shared frame and flipped).
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _Y = new THREE.Vector3(0, 1, 0);
function placeInto(m, x, y, z, yaw, s = 1, model = false) {
  _q.setFromAxisAngle(_Y, model ? Math.PI - yaw : -yaw);
  return m.compose(_p.set(x, y, -z), _q, _s.set(s, s, s));
}

export async function run(id = "c") {
  const FULL = id === "g";
  const canvas = document.getElementById("view");
  // (G smooths edges in its own MSAA 4 picture, as look A does, so not here.)
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !FULL, powerPreference: "high-performance" });
  // Same pixel count as the others: 1.4 pixels per point at most.
  renderer.setPixelRatio(Math.min(1.4, window.devicePixelRatio || 1));
  // (Count every drawing in a frame, the shadow and effect passes included, as Babylon does.)
  renderer.info.autoReset = false;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  if (FULL) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
  }
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera((0.9 * 180) / Math.PI, window.innerWidth / window.innerHeight, 0.3, 2000);
  let composer = null;
  let csm = null;
  const fit = () => {
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    composer?.setSize(window.innerWidth, window.innerHeight);
  };
  fit();
  window.addEventListener("resize", () => {
    fit();
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    csm?.updateFrustums();
  });

  const ktx2 = new KTX2Loader().detectSupport(renderer);
  const gltf = new GLTFLoader().setKTX2Loader(ktx2);

  // ----- Light and sky (the game's sky picture and sun) -----
  const [sunJson, hdr] = await Promise.all([fetch(`${ASSETS}sky/sun.json`).then((r) => r.json()), new HDRLoader().loadAsync(`${ASSETS}sky/sky_2k.hdr`)]);
  hdr.mapping = THREE.EquirectangularReflectionMapping;
  scene.background = hdr;
  scene.environment = hdr;
  scene.environmentIntensity = 0.9;
  scene.fog = new THREE.FogExp2(new THREE.Color(0.64, 0.71, 0.79), 0.0011);
  const toSun = new THREE.Vector3(sunJson.direction[0], sunJson.direction[1], -sunJson.direction[2]).normalize();
  const sunColour = lin(1.0, 0.975, 0.945);
  if (FULL) {
    // Look A's shadows: 2 cascades of 1024 pixels over the nearest 100 m, soft (PCF) edges.
    csm = new CSM({ camera, parent: scene, cascades: 2, maxFar: 100, mode: "practical", shadowMapSize: 1024, lightDirection: toSun.clone().negate(), lightIntensity: 3.4, lightNear: 1, lightFar: 600, lightMargin: 150, shadowBias: -0.0002 });
    csm.fade = true;
    for (const l of csm.lights) {
      l.color.copy(sunColour);
      l.shadow.normalBias = 0.02;
    }
  } else {
    const sun = new THREE.DirectionalLight(sunColour, 3.4);
    sun.position.copy(toSun).multiplyScalar(100);
    scene.add(sun);
  }

  // ----- Materials -----
  const texCache = new Map();
  // `colour`: a colour picture (sRGB); otherwise data (normal or ARM: ao, roughness, metal).
  const tex = async (file, colour = true) => {
    if (!texCache.has(file)) {
      texCache.set(
        file,
        ktx2.loadAsync(`${ASSETS}textures/${file}.ktx2`).then((t) => {
          t.wrapS = t.wrapT = THREE.RepeatWrapping;
          t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
          t.anisotropy = 4;
          return t;
        }),
      );
    }
    return texCache.get(file);
  };
  const allMats = new Set(); // (G: every lit material learns about the shadow cascades)
  const lit = (m) => {
    if (csm && !allMats.has(m)) csm.setupMaterial(m);
    allMats.add(m);
    return m;
  };
  const SURF = { asphalt: 1, pavers: 1, grass: 1, brick: 1, plaster: 1, sandstone: 1 };
  const PLAIN = { roof: [0.16, 0.16, 0.18, 0, 0.8], window: [0.05, 0.07, 0.09, 0, 0.08], paint: [0.85, 0.85, 0.82, 0, 0.8], lamp: [0.12, 0.13, 0.14, 0.6, 0.4] };
  const mats = new Map();
  const mat = async (kind) => {
    if (!mats.has(kind)) {
      if (SURF[kind] && FULL) {
        // As the game's surfaceMaterial: colour + normal + ARM. (three.js reads
        // ao from red, roughness from green and metal from blue, as packed.)
        const arm = await tex(`${kind}_arm`, false);
        mats.set(kind, new THREE.MeshStandardMaterial({ map: await tex(`${kind}_color`), normalMap: await tex(`${kind}_normal`, false), aoMap: arm, roughnessMap: arm, metalnessMap: arm, roughness: 1, metalness: 1 }));
      } else if (SURF[kind]) mats.set(kind, new THREE.MeshStandardMaterial({ map: await tex(`${kind}_color`), roughness: 0.9, metalness: 0, vertexColors: true }));
      else {
        const [r, g, b, metal, rough] = PLAIN[kind];
        mats.set(kind, new THREE.MeshStandardMaterial({ color: lin(r, g, b), metalness: metal, roughness: rough, vertexColors: !FULL && kind !== "lamp" }));
      }
      lit(mats.get(kind));
    }
    return mats.get(kind);
  };
  // G: what casts and catches shadows, as look A (the flat ground only catches them).
  const shade = (o, cast = true) => {
    if (!FULL) return o;
    o.castShadow = cast;
    o.receiveShadow = true;
    return o;
  };

  // ----- The street (world-geo.js; merged by kind in C, piece by piece in G as in the game) -----
  // (G has real shadows, so not the darkening painted at the foot of walls.)
  for (const [key, { kind, geo }] of buildStreet({ merge: !FULL })) {
    const m = new THREE.Mesh(toGeometry(geo, !FULL), await mat(kind));
    m.name = `w_${key}`;
    m.matrixAutoUpdate = false;
    shade(m, !/^(grass#ground|asphalt|paint)/.test(key));
    scene.add(m);
  }

  // ----- Trees and lamps, drawn many times each -----
  const instanced = (geometry, material, list, matrixOf) => {
    const im = new THREE.InstancedMesh(geometry, material, list.length);
    const m = new THREE.Matrix4();
    list.forEach((it, i) => im.setMatrixAt(i, matrixOf(it, m)));
    im.computeBoundingSphere();
    im.matrixAutoUpdate = false;
    shade(im);
    scene.add(im);
    return im;
  };
  const bark = lit(new THREE.MeshStandardMaterial({ map: await tex("bark_color"), normalMap: FULL ? await tex("bark_normal", false) : null, roughness: 0.9, metalness: 0 }));
  const leafMat = async (file) => lit(new THREE.MeshStandardMaterial({ map: await tex(file), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.85, metalness: 0 }));
  for (const kind of ["broad", "fir"]) {
    const list = TREES.filter((t) => t.kind === kind);
    const at = (t, m) => {
      const p = treeSpot(t);
      return placeInto(m, p.x, p.y, p.z, p.yaw, p.s);
    };
    instanced(toGeometry(treeCards(kind), false), await leafMat(kind === "fir" ? "leaves_fir" : "leaves_broad"), list, at);
    const [th, r0, r1] = TRUNK[kind];
    const trunk = new THREE.CylinderGeometry(r1, r0, th, 8);
    trunk.translate(0, th / 2 - 0.3, 0);
    instanced(trunk, bark, list, at);
  }
  {
    const pole = new THREE.CylinderGeometry(0.065, 0.1, 7, 10).translate(0, 3.5, 0);
    const arm = new THREE.BoxGeometry(1.4, 0.1, 0.1).translate(0.7, 6.9, 0);
    const head = new THREE.BoxGeometry(0.7, 0.16, 0.32).translate(1.35, 6.82, 0);
    // (Shapes made here are already in three.js's own frame: the arm points +x either way.)
    instanced(mergeGeometries([pole, arm, head]), await mat("lamp"), LAMPS, (l, m) => placeInto(m, l.x, KERB, l.z, l.face > 0 ? 0 : Math.PI));
  }

  // ----- Cars -----
  const load = (file) => gltf.loadAsync(`${ASSETS}vehicles/${file}.glb${STAMP}`);
  // Look B's car recipe (C): the bumpy-surface pictures go; colour and finish
  // stay. G keeps everything, as look A.
  const restyle = (m) => {
    if (!m) return m;
    if (!FULL) m.normalMap = null;
    if (/glass/i.test(m.name)) {
      m.transparent = true;
      m.opacity = Math.min(m.opacity, 0.6);
    }
    m.needsUpdate = true;
    return lit(m);
  };
  const you = (await load(PLAYER_CAR)).scene;
  you.traverse((o) => {
    if (!o.isMesh) return;
    o.material = restyle(o.material);
    shade(o);
  });
  scene.add(you);

  // The traffic: each kind's parts merged into one shape per material, each
  // drawn once per car of that kind (as the game and look B do).
  const MAX = TRAFFIC_LEVELS[TRAFFIC_LEVELS.length - 1];
  const kinds = {};
  for (const kind of TRAFFIC_KINDS) {
    const root = (await load(`${kind}_lod`)).scene;
    root.updateMatrixWorld(true);
    const byMat = new Map();
    root.traverse((o) => {
      if (!o.isMesh) return;
      const g = new THREE.BufferGeometry();
      for (const a of ["position", "normal", "uv"]) {
        const src = o.geometry.getAttribute(a);
        if (!src) continue;
        // (A plain copy: cloning a shared, interleaved buffer only warns and does the same.)
        const out = new Float32Array(src.count * src.itemSize);
        for (let k = 0; k < src.count; k++) for (let c = 0; c < src.itemSize; c++) out[k * src.itemSize + c] = [src.getX, src.getY, src.getZ, src.getW][c].call(src, k); // (getX etc. undo any packing)
        g.setAttribute(a, new THREE.BufferAttribute(out, src.itemSize));
      }
      if (!g.getAttribute("uv")) g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(g.getAttribute("position").count * 2), 2));
      if (o.geometry.index) g.setIndex(o.geometry.index.clone());
      else g.setIndex([...Array(g.getAttribute("position").count).keys()]);
      g.applyMatrix4(o.matrixWorld);
      const mm = restyle(o.material);
      if (!byMat.has(mm)) byMat.set(mm, []);
      byMat.get(mm).push(g);
    });
    const parts = [];
    for (const [m, list] of byMat) {
      const im = new THREE.InstancedMesh(list.length > 1 ? mergeGeometries(list) : list[0], m, MAX);
      im.frustumCulled = false; // (the cars move every frame; skip the bounds check)
      im.count = 0;
      shade(im);
      scene.add(im);
      parts.push(im);
    }
    kinds[kind] = { parts, cars: [] };
  }
  const setTraffic = (n) => {
    const cars = trafficLayout(n);
    for (const k of Object.values(kinds)) k.cars = [];
    for (const c of cars) kinds[c.kind].cars.push(c);
    for (const k of Object.values(kinds)) for (const p of k.parts) p.count = k.cars.length;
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
  const blobGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const blobMat = new THREE.MeshBasicMaterial({ color: 0x000000, map: new THREE.CanvasTexture(blobCanvas), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const blobs = new THREE.InstancedMesh(blobGeo, blobMat, TREES.length + MAX + 1);
  blobs.frustumCulled = false;
  blobs.renderOrder = 1;
  {
    const m = new THREE.Matrix4();
    TREES.forEach((t, i) => blobs.setMatrixAt(i, m.compose(_p.set(t.x, (Math.abs(t.x) < 8 ? KERB : 0) + 0.02, -t.z), _q.identity(), _s.set(6 * t.s, 1, 6 * t.s))));
  }
  if (!FULL) scene.add(blobs); // (G has real shadows instead)

  // ----- G's effects, as look A: MSAA 4, bloom, ACES tone mapping, grading -----
  if (FULL) {
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
    composer = new EffectComposer(renderer, target);
    composer.addPass(new RenderPass(scene, camera));
    // (Babylon's bloom in A: threshold 0.92, weight 0.22, at half size.)
    composer.addPass(new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.22, 0.4, 0.92));
    composer.addPass(new OutputPass());
    composer.addPass(new ShaderPass(GradeShader));
    fit();
  }

  // ----- Panel -----
  // (Draw calls cover the whole frame, shadow and effect passes included.)
  const stats = () => ({ draws: renderer.info.render.calls, tris: renderer.info.render.triangles, texMB: null });
  const hud = createHud({ id, name: NAMES[id], getStats: stats, setTraffic });
  setTraffic(hud.traffic());

  // ----- Every frame -----
  const tmp = new THREE.Matrix4();
  const update = (t) => {
    const p = poseAt(SPEED * t);
    placeInto(tmp, p.x, 0, p.z, p.yaw, 1, true);
    tmp.decompose(you.position, you.quaternion, you.scale);
    const c = cameraAt(t);
    camera.position.set(c.pos[0], c.pos[1], -c.pos[2]);
    camera.lookAt(c.target[0], c.target[1], -c.target[2]);
    let b = TREES.length;
    const putBlob = (x, z, yaw) => {
      if (FULL) return;
      _q.setFromAxisAngle(_Y, -yaw);
      blobs.setMatrixAt(b++, tmp.compose(_p.set(x, 0.03, -z), _q, _s.set(2.5, 1, 5.2)));
    };
    putBlob(p.x, p.z, p.yaw);
    for (const k of Object.values(kinds)) {
      k.cars.forEach((car, i) => {
        const q = trafficPose(car, t);
        placeInto(tmp, q.x, 0, q.z, q.yaw, 1, true);
        for (const part of k.parts) part.setMatrixAt(i, tmp);
        putBlob(q.x, q.z, q.yaw);
      });
      for (const part of k.parts) part.instanceMatrix.needsUpdate = true;
    }
    blobs.count = b;
    blobs.instanceMatrix.needsUpdate = true;
  };

  // One whole frame: shadow cascades follow the camera, then the scene (and G's effects).
  const draw = () => {
    renderer.info.reset();
    if (csm) {
      camera.updateMatrixWorld();
      csm.update();
    }
    if (composer) composer.render();
    else renderer.render(scene, camera);
  };

  update(0);
  // Compile every shader before the clock starts (as Babylon's whenReady).
  await renderer.compileAsync(scene, camera);
  draw();
  document.getElementById("loading")?.remove();
  hud.ready();
  const gl = renderer.getContext();
  window.__preview = {
    stop: () => renderer.setAnimationLoop(null),
    render: draw,
    gl,
    size: () => [gl.drawingBufferWidth, gl.drawingBufferHeight],
    update,
    setTraffic,
    stats,
  };
  renderer.setAnimationLoop(() => {
    hud.begin();
    update(hud.time());
    draw();
    hud.end();
  });
}
