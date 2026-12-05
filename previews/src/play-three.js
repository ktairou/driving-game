// Playable preview G: the house and street (play-world.js) in three.js, with
// look A's full recipe as preview G has it: colour + normal + ARM pictures,
// 2 shadow cascades (the CSM add-on), MSAA 4, bloom, ACES, colour grading.
// Drive, get out, walk in, switch things on (play-ui.js).
//
// three.js is right-handed: the shared data is left-handed, so z is negated
// on the way in, and turns about y change sign.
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
import { WORLD, createPlay, createTvPicture } from "./play-ui.js";
import { PLAIN, TEXTURED, GLASS_ALPHA, LIGHT_COLOUR } from "./play-world.js";
import { treeCards, treeSpot, TRUNK } from "./world-geo.js";
import { KERB, TRAFFIC_KINDS, PLAYER_CAR } from "./scene-data.js";
import { trafficLayout, trafficPose } from "./route.js";

const ASSETS = "../assets/";
const STAMP = `?v=${typeof __BUILD__ === "undefined" ? "dev" : __BUILD__}`;
const NAME = "G · Play: three.js";
const BULB = 5; // indoor light strength when on (candela; set by eye to match A)
const lin = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.LinearSRGBColorSpace);

// Look A's colour grading in one pass, after tone mapping.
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

// A shape from play-world.js as a three.js geometry (z flipped).
function toGeometry(g) {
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
  geo.setIndex(new THREE.BufferAttribute(g.p.length / 3 > 65535 ? Uint32Array.from(g.i) : Uint16Array.from(g.i), 1));
  return geo;
}
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _Y = new THREE.Vector3(0, 1, 0);
// Placed at shared (x, y, z), turned by shared yaw; `model`: a glTF car (faces +z in its file).
function placeInto(m, x, y, z, yaw, s = 1, model = false) {
  _q.setFromAxisAngle(_Y, model ? Math.PI - yaw : -yaw);
  return m.compose(_p.set(x, y, -z), _q, _s.set(s, s, s));
}

export async function run() {
  const canvas = document.getElementById("view");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(1.4, window.devicePixelRatio || 1));
  renderer.info.autoReset = false;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera((0.95 * 180) / Math.PI, window.innerWidth / window.innerHeight, 0.1, 2000);
  let composer = null;
  const fit = () => {
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    composer?.setSize(window.innerWidth, window.innerHeight);
  };
  fit();

  const ktx2 = new KTX2Loader().detectSupport(renderer);
  const gltf = new GLTFLoader().setKTX2Loader(ktx2);

  // ----- Sky, sun (2 shadow cascades), fog -----
  const [sunJson, hdr] = await Promise.all([fetch(`${ASSETS}sky/sun.json`).then((r) => r.json()), new HDRLoader().loadAsync(`${ASSETS}sky/sky_2k.hdr`)]);
  hdr.mapping = THREE.EquirectangularReflectionMapping;
  scene.background = hdr;
  scene.environment = hdr;
  scene.environmentIntensity = 0.9;
  scene.fog = new THREE.FogExp2(new THREE.Color(0.64, 0.71, 0.79), 0.0011);
  const toSun = new THREE.Vector3(sunJson.direction[0], sunJson.direction[1], -sunJson.direction[2]).normalize();
  const csm = new CSM({ camera, parent: scene, cascades: 2, maxFar: 100, mode: "practical", shadowMapSize: 1024, lightDirection: toSun.clone().negate(), lightIntensity: 3.4, lightNear: 1, lightFar: 600, lightMargin: 150, shadowBias: -0.0002 });
  csm.fade = true;
  for (const l of csm.lights) {
    l.color.copy(lin(1.0, 0.975, 0.945));
    l.shadow.normalBias = 0.02;
  }
  window.addEventListener("resize", () => {
    fit();
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    csm.updateFrustums();
  });

  // ----- Surfaces -----
  const texCache = new Map();
  const tex = async (file, colour = true) => {
    if (!texCache.has(file))
      texCache.set(
        file,
        ktx2.loadAsync(`${ASSETS}textures/${file}.ktx2`).then((t) => {
          t.wrapS = t.wrapT = THREE.RepeatWrapping;
          t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
          t.anisotropy = 4;
          return t;
        }),
      );
    return texCache.get(file);
  };
  const lit = (m) => {
    csm.setupMaterial(m);
    return m;
  };
  const plain = (kind) => {
    const [r, g, b, metal, rough] = PLAIN[kind];
    return lit(new THREE.MeshStandardMaterial({ color: lin(r, g, b), metalness: metal, roughness: rough }));
  };
  const mats = new Map();
  const mat = async (kind) => {
    if (!mats.has(kind)) {
      let m;
      if (TEXTURED.has(kind)) {
        const arm = await tex(`${kind}_arm`, false);
        m = lit(new THREE.MeshStandardMaterial({ map: await tex(`${kind}_color`), normalMap: await tex(`${kind}_normal`, false), aoMap: arm, roughnessMap: arm, metalnessMap: arm, roughness: 1, metalness: 1 }));
      } else {
        m = plain(kind);
        if (kind === "glass") {
          m.transparent = true;
          m.opacity = GLASS_ALPHA;
          m.depthWrite = false;
        }
      }
      mats.set(kind, m);
    }
    return mats.get(kind);
  };

  // ----- Street and house -----
  const NO_CAST = /^(grass#ground|asphalt|paint|pavers#(drive|path|pwgap)|wood|tile|rug|glass)/;
  for (const [key, { kind, geo }] of WORLD.geos) {
    const m = new THREE.Mesh(toGeometry(geo), await mat(kind));
    m.name = `w_${key}`;
    m.matrixAutoUpdate = false;
    m.castShadow = !NO_CAST.test(key);
    m.receiveShadow = true;
    scene.add(m);
  }

  // ----- Trees and street lamps, drawn many times each -----
  const instanced = (geometry, material, list, matrixOf) => {
    const im = new THREE.InstancedMesh(geometry, material, list.length);
    const m = new THREE.Matrix4();
    list.forEach((it, i) => im.setMatrixAt(i, matrixOf(it, m)));
    im.computeBoundingSphere();
    im.matrixAutoUpdate = false;
    im.castShadow = im.receiveShadow = true;
    scene.add(im);
  };
  const bark = lit(new THREE.MeshStandardMaterial({ map: await tex("bark_color"), normalMap: await tex("bark_normal", false), roughness: 0.9, metalness: 0 }));
  for (const kind of ["broad", "fir"]) {
    const list = WORLD.trees.filter((t) => t.kind === kind);
    const at = (t, m) => {
      const p = treeSpot(t);
      return placeInto(m, p.x, p.y, p.z, p.yaw, p.s);
    };
    const leaves = lit(new THREE.MeshStandardMaterial({ map: await tex(kind === "fir" ? "leaves_fir" : "leaves_broad"), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.85, metalness: 0 }));
    instanced(toGeometry(treeCards(kind)), leaves, list, at);
    const [th, r0, r1] = TRUNK[kind];
    instanced(new THREE.CylinderGeometry(r1, r0, th, 8).translate(0, th / 2 - 0.3, 0), bark, list, at);
  }
  {
    const pole = new THREE.CylinderGeometry(0.065, 0.1, 7, 10).translate(0, 3.5, 0);
    const arm = new THREE.BoxGeometry(1.4, 0.1, 0.1).translate(0.7, 6.9, 0);
    const head = new THREE.BoxGeometry(0.7, 0.16, 0.32).translate(1.35, 6.82, 0);
    instanced(mergeGeometries([pole, arm, head]), await mat("lamp"), WORLD.lamps, (l, m) => placeInto(m, l.x, KERB, l.z, l.face > 0 ? 0 : Math.PI));
  }

  // ----- Doors, lamps and the TV -----
  const doorMeshes = [];
  for (const d of WORLD.doors) {
    const m = new THREE.Mesh(toGeometry(d.geo), await mat("darkwood"));
    m.castShadow = m.receiveShadow = true;
    scene.add(m);
    doorMeshes.push({ d, m });
  }
  const bulbs = WORLD.lights.map((l) => {
    const shade = plain("shade");
    const fixture = new THREE.Mesh(toGeometry(l.fixture), shade);
    scene.add(fixture);
    const light = new THREE.PointLight(lin(...LIGHT_COLOUR), 0, l.range, 2); // (off; kept so switching never rebuilds a shader)
    light.position.set(l.pos[0], l.pos[1], -l.pos[2]);
    scene.add(light);
    return { l, shade, light, on: null };
  });
  const tvPic = createTvPicture();
  const tvTex = new THREE.CanvasTexture(tvPic.canvas);
  tvTex.colorSpace = THREE.SRGBColorSpace;
  const tvMat = plain("screen");
  tvMat.emissiveMap = tvTex;
  tvMat.emissive = new THREE.Color(1, 1, 1);
  const tvMesh = new THREE.Mesh(toGeometry(WORLD.tv.geo), tvMat);
  tvMesh.receiveShadow = true;
  scene.add(tvMesh);

  // ----- Cars -----
  const load = (file) => gltf.loadAsync(`${ASSETS}vehicles/${file}.glb${STAMP}`);
  const restyle = (m) => {
    if (!m) return m;
    if (/glass/i.test(m.name)) {
      m.transparent = true;
      m.opacity = Math.min(m.opacity, 0.6);
    }
    m.needsUpdate = true;
    return lit(m);
  };
  const seen = new Set();
  const once = (m) => (seen.has(m) ? m : (seen.add(m), restyle(m)));
  const you = (await load(PLAYER_CAR)).scene;
  you.traverse((o) => {
    if (!o.isMesh) return;
    o.material = once(o.material);
    o.castShadow = o.receiveShadow = true;
  });
  scene.add(you);
  // Traffic: the southbound lane and the parked cars (your lane stays clear).
  const cars = trafficLayout(20).filter((c) => c.lane !== "nb");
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
        const out = new Float32Array(src.count * src.itemSize);
        for (let k = 0; k < src.count; k++) for (let c = 0; c < src.itemSize; c++) out[k * src.itemSize + c] = [src.getX, src.getY, src.getZ, src.getW][c].call(src, k);
        g.setAttribute(a, new THREE.BufferAttribute(out, src.itemSize));
      }
      if (!g.getAttribute("uv")) g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(g.getAttribute("position").count * 2), 2));
      if (o.geometry.index) g.setIndex(o.geometry.index.clone());
      else g.setIndex([...Array(g.getAttribute("position").count).keys()]);
      g.applyMatrix4(o.matrixWorld);
      const mm = once(o.material);
      if (!byMat.has(mm)) byMat.set(mm, []);
      byMat.get(mm).push(g);
    });
    const mine = cars.filter((c) => c.kind === kind);
    const parts = [];
    for (const [m, list] of byMat) {
      const im = new THREE.InstancedMesh(list.length > 1 ? mergeGeometries(list) : list[0], m, Math.max(1, mine.length));
      im.frustumCulled = false;
      im.count = mine.length;
      im.castShadow = im.receiveShadow = true;
      scene.add(im);
      parts.push(im);
    }
    kinds[kind] = { parts, cars: mine };
  }

  // ----- Effects: MSAA 4, bloom, ACES, grading -----
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 }));
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.22, 0.4, 0.92));
  composer.addPass(new OutputPass());
  composer.addPass(new ShaderPass(GradeShader));
  fit();

  // ----- Each frame: copy the game's state onto the scene -----
  const tmp = new THREE.Matrix4();
  const apply = (game) => {
    const { S } = game;
    placeInto(tmp, S.car.x, S.car.y, S.car.z, S.car.yaw, 1, true);
    tmp.decompose(you.position, you.quaternion, you.scale);
    for (const { d, m } of doorMeshes) {
      m.position.set(d.hinge[0], d.hinge[1], -d.hinge[2]);
      m.rotation.y = -game.doorYaw(d);
    }
    for (const b of bulbs) {
      const on = S.light[b.l.id];
      if (on === b.on) continue;
      b.on = on;
      b.light.intensity = on ? BULB * b.l.power : 0;
      b.shade.emissive = on ? lin(...LIGHT_COLOUR).multiplyScalar(3) : new THREE.Color(0, 0, 0);
    }
    if (tvPic.update(S.clock, S.tv)) tvTex.needsUpdate = true;
    for (const k of Object.values(kinds)) {
      k.cars.forEach((car, i) => {
        const q = trafficPose(car, S.clock);
        placeInto(tmp, q.x, 0, q.z, q.yaw, 1, true);
        for (const part of k.parts) part.setMatrixAt(i, tmp);
      });
      for (const part of k.parts) part.instanceMatrix.needsUpdate = true;
    }
    camera.position.set(S.cam.pos[0], S.cam.pos[1], -S.cam.pos[2]);
    camera.lookAt(S.cam.target[0], S.cam.target[1], -S.cam.target[2]);
  };
  const draw = () => {
    renderer.info.reset();
    camera.updateMatrixWorld();
    csm.update();
    composer.render();
  };

  const stats = () => ({ draws: renderer.info.render.calls, tris: renderer.info.render.triangles, texMB: null });
  const play = createPlay({ id: "pg", name: NAME, canvas, getStats: stats, apply });
  apply(play.game);
  // Every shader before the clock starts (the indoor lights are already in
  // the scene at strength 0, so switching them on later compiles nothing).
  await renderer.compileAsync(scene, camera);
  draw();
  document.getElementById("loading")?.remove();
  play.ready();
  const gl = renderer.getContext();
  window.__preview = { stop: () => renderer.setAnimationLoop(null), render: draw, gl, size: () => [gl.drawingBufferWidth, gl.drawingBufferHeight], update: play.at, setTraffic() {}, stats, game: play.game };
  renderer.setAnimationLoop(() => {
    play.frame();
    draw();
    play.done();
  });
}
