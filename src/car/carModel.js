import { ImportMeshAsync, TransformNode, Color3, DynamicTexture, Texture, PBRMaterial, Vector3, Mesh, VertexBuffer, Quaternion, Matrix, Ray } from "@babylonjs/core";
import { BRIGHT } from "../look.js";
import "@babylonjs/loaders/glTF";
import { measureCockpit, samplePaint } from "./cabin.js";
import { findTailLamps } from "./carFx.js";
import { hasTrims, makeTrims, trimMaterial } from "./trims.js";
import { hasRims, makeWheel, rimFor, wheelMaterial } from "./rims.js";

export const WHEEL_RADIUS = 0.38;
const WHEELS = [
  { name: "WheelFrontL", front: true, left: true },
  { name: "WheelFrontR", front: true, left: false },
  { name: "WheelRearL", front: false, left: true },
  { name: "WheelRearR", front: false, left: false },
];

function plateTexture(scene) {
  // glTF uvs expect textures that are not flipped vertically.
  const t = new DynamicTexture("plate", { width: 512, height: 128 }, scene, true, Texture.TRILINEAR_SAMPLINGMODE, undefined, false);
  const c = t.getContext();
  c.fillStyle = "#f4f1e8";
  c.fillRect(0, 0, 512, 128);
  c.strokeStyle = "#20242a";
  c.lineWidth = 6;
  c.strokeRect(6, 6, 500, 116);
  c.fillStyle = "#1b1f24";
  c.font = "bold 78px Arial, Helvetica, sans-serif";
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillText("DRIVE 1", 256, 68);
  t.update(false);
  return t;
}

// Babylon can only merge parts that carry the same vertex attributes; fill
// any missing ones (e.g. a second uv set) with zeros first.
function mergeParts(parts, multiMaterial) {
  const kinds = new Set();
  for (const m of parts) for (const k of m.getVerticesDataKinds()) kinds.add(k);
  for (const m of parts) {
    for (const k of kinds) {
      if (m.isVerticesDataPresent(k)) continue;
      const stride = VertexBuffer.DeduceStride(k);
      m.setVerticesData(k, new Float32Array(m.getTotalVertices() * stride), false, stride);
    }
  }
  // Sources are kept here: parts are parents of other parts, so disposing one
  // early would take its children with it. The caller disposes them after.
  const mirrored = parts[0].computeWorldMatrix(true).determinant() < 0;
  const merged = Mesh.MergeMeshes(parts, false, true, undefined, multiMaterial, multiMaterial);
  // Babylon skips the winding fix for a mirrored part when it is merged on
  // its own (the glTF importer mirrors everything), leaving it inside out.
  if (parts.length === 1 && mirrored) merged.flipFaces(false);
  return merged;
}

// The model's front wheels were saved turned ~30 degrees (a steering pose),
// so their axle isn't square to the car. Spinning them like that makes them
// wobble. Measure the axle (the wheel's local X) and return a matrix that
// squares it up around the wheel centre `p`.
function axleFix(node, p) {
  const axle = Vector3.TransformNormal(Vector3.Right(), node.computeWorldMatrix(true)).normalize();
  const square = Quaternion.Identity();
  Quaternion.FromUnitVectorsToRef(axle, axle.x >= 0 ? Vector3.Right() : Vector3.Left(), square);
  return Matrix.Translation(-p.x, -p.y, -p.z).multiply(Matrix.FromQuaternionToRef(square, new Matrix())).multiply(Matrix.Translation(p.x, p.y, p.z));
}

// The bright look (look.js): the concept car's black cabin in cream plastic
// and brown leather, with blue dials. (Linear colours; a little of their own
// light so the side away from the windows isn't murky.)
const BRIGHT_INSIDE = {
  "Interior 1": [0.6, 0.53, 0.4],
  "Interior 2": [0.2, 0.085, 0.035],
  "Panel Sides": [0.5, 0.43, 0.32],
  Floormat: [0.09, 0.065, 0.05],
};
function brightInterior(materials) {
  for (const m of materials) {
    // (Every "Interior 3" colour choice: the seats and door panels, in tan leather.)
    const c = BRIGHT_INSIDE[m.name] ?? (/^Interior 3/.test(m.name) ? [0.34, 0.15, 0.06] : null);
    if (c) {
      m.albedoColor = new Color3(...c);
      m.emissiveColor = new Color3(...c).scale(0.12);
      // (Its daytime glow: cabin.js dims it after dark.)
      m.dayEmissive = m.emissiveColor.clone();
      m.roughness = 0.5;
    }
    if (m.name === "Dashboard") m.emissiveColor = new Color3(0.12, 0.55, 1);
  }
}

function fixMaterials(scene, materials, plate = true) {
  const license = [...materials].find((m) => m.name === "License");
  const logoTexture = license?.albedoTexture;
  for (const m of materials) {
    if (!(m instanceof PBRMaterial)) continue;
    // The sample model carries the Khronos logo on its plate, rims and calipers.
    if (logoTexture && m.emissiveTexture === logoTexture) {
      m.emissiveTexture = null;
      m.emissiveColor = Color3.Black();
    }
    // The paint has a fine metal-flake texture. On an iPad screen it sparkles
    // and shimmers under street lights, so keep only a hint of it.
    if (/^Paint/.test(m.name) && m.bumpTexture) m.bumpTexture.level = 0.08;
    if (m.name === "Glass") {
      m.subSurface.isRefractionEnabled = false;
      m.albedoColor = new Color3(0.02, 0.025, 0.03);
      m.metallic = 0;
      m.roughness = 0.04;
      m.alpha = 0.42;
      m.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
      m.backFaceCulling = false;
    }
  }
  if (BRIGHT) brightInterior(materials);
  // The bright look: a glossy clear coat on the paint you drive (not the
  // traffic's, drawn many times), so it shines with crisp reflections.
  if (BRIGHT && plate) {
    for (const m of materials) {
      if (!(m instanceof PBRMaterial) || !/^Paint 1/.test(m.name)) continue;
      m.clearCoat.isEnabled = true;
      m.clearCoat.intensity = 1;
      m.clearCoat.roughness = 0.03;
      // (And stronger reflections of the sky in it.)
      m.environmentIntensity = 1.7;
    }
  }
  if (license) {
    license.albedoTexture = plate ? plateTexture(scene) : null;
    if (!plate) license.albedoColor = new Color3(0.9, 0.9, 0.86);
    if (license.albedoTexture) license.albedoTexture.wrapU = license.albedoTexture.wrapV = Texture.CLAMP_ADDRESSMODE;
  }
}

// The concept car's file has other paints and trims to choose from, which
// nothing here wears: they go, or some would be left behind at every swap.
function dropSpares(scene) {
  const worn = new Set();
  for (const m of scene.meshes) {
    if (m.material) worn.add(m.material);
    for (const s of m.material?.subMaterials ?? []) worn.add(s);
  }
  for (const m of [...scene.materials]) {
    if (!/^(Paint [12]|Interior 3) (Pearl|Graphite|Carmine)$/.test(m.name) || worn.has(m)) continue;
    for (const t of m.getActiveTextures()) t.dispose();
    m.dispose();
  }
}

// The extra details (trims.js) for a traffic kind, ready to be merged with its
// parts. (One material does for all of the plain kinds.)
let shared = null;
function trafficTrims(scene, id, parts) {
  if (shared?.getScene() !== scene) shared = trimMaterial(scene);
  const mesh = makeTrims(scene, id, parts, shared);
  // (Only parts wound the same way round can be merged.)
  const way = parts[0].sideOrientation;
  if (mesh.sideOrientation !== way) {
    mesh.flipFaces(false);
    mesh.sideOrientation = way;
  }
  return mesh;
}

// Light version for traffic and parked cars: everything merged into one
// mesh (one piece per material), ready to be drawn many times at once.
export async function loadCarLod(scene) {
  const result = await ImportMeshAsync("assets/car/concept_car_lod.glb", scene, {
    pluginOptions: { gltf: { createInstances: false, extensionOptions: { KHR_materials_transmission: { enabled: false } } } },
  });
  const gltfRoot = result.meshes[0];
  const materials = new Set(result.meshes.map((m) => m.material).filter(Boolean));
  fixMaterials(scene, materials, false);
  // Paint is white here; each car's colour comes from its own instance colour.
  for (const m of materials) if (/^Paint 1/.test(m.name)) m.albedoColor = new Color3(1, 1, 1);
  // (Its wheels are drawn separately: rims.js.)
  const wheels = [];
  const handled = new Set();
  for (const w of WHEELS) {
    const node = result.transformNodes.find((n) => n.name === w.name);
    if (!node) continue;
    const pos = node.getAbsolutePosition().clone();
    const parts = node.getChildMeshes(false).filter((m) => m.getTotalVertices() > 0);
    parts.forEach((m) => handled.add(m));
    const merged = mergeParts(parts, true);
    merged.bakeTransformIntoVertices(axleFix(node, pos));
    wheels.push(wheelSpot([merged]));
    merged.dispose();
  }
  const bodyParts = result.meshes.filter((m) => m.getTotalVertices() > 0 && !handled.has(m));
  // Its tail lamps, for the brake lights on the traffic version (the lamp
  // material is shared by every car drawn, so it can't light up for just one).
  const tailLamps = await findTailLamps(bodyParts, { test: /^Brakelight$/, red: false });
  const trims = trafficTrims(scene, "gt", bodyParts);
  const mesh = mergeParts([...bodyParts, trims], true);
  mesh.name = "carLod";
  gltfRoot.dispose();
  trims.dispose();
  mesh.isPickable = false;
  mesh.metadata = { tailLamps, wheels };
  dropSpares(scene);
  return mesh;
}

// Loads the car and rearranges it into:
//   root (position + heading + ground tilt)
//     body (extra lean from braking / cornering)
//       glTF model
//     wheel steer nodes -> wheel spin nodes -> wheel meshes
export async function loadCar(scene, onProgress) {
  const result = await ImportMeshAsync("assets/car/concept_car.glb", scene, {
    onProgress: (e) => e.lengthComputable && onProgress?.(e.loaded / e.total),
    pluginOptions: {
      gltf: {
        // Real meshes (not instances) so the parts can be merged below.
        createInstances: false,
        // Real glass refraction renders the whole scene a second time each
        // frame; far too costly on an iPad. We use simple tinted glass instead.
        extensionOptions: { KHR_materials_transmission: { enabled: false } },
      },
    },
  });
  const gltfRoot = result.meshes[0];

  const root = new TransformNode("car", scene);
  root.rotationQuaternion = null;
  const body = new TransformNode("carBody", scene);
  body.parent = root;
  gltfRoot.parent = body;

  // --- Materials ----------------------------------------------------------------
  const materials = new Set(result.meshes.map((m) => m.material).filter(Boolean));
  fixMaterials(scene, materials);

  // --- Wheels ---------------------------------------------------------------------
  root.computeWorldMatrix(true);
  body.computeWorldMatrix(true);
  const wheels = [];
  for (const w of WHEELS) {
    const node = scene.getTransformNodeByName(w.name);
    if (!node) throw new Error(`car model is missing ${w.name}`);
    node.computeWorldMatrix(true);
    const pos = node.getAbsolutePosition().clone();
    const steer = new TransformNode(`${w.name}_steer`, scene);
    steer.parent = root;
    steer.position = pos;
    const spin = new TransformNode(`${w.name}_spin`, scene);
    spin.parent = steer;
    node.setParent(spin);
    wheels.push({ ...w, steer, spin, rest: pos.clone(), offset: 0 });
  }

  // The model arrives as ~110 separate parts. Merge them by material (body)
  // and per wheel, so the iPad has far fewer pieces to draw each frame.
  const meshes = [];
  const wheelParts = new Set();
  for (const w of wheels) {
    const node = scene.getTransformNodeByName(w.name);
    const fix = axleFix(node, w.rest);

    const parts = w.spin.getChildMeshes(false).filter((m) => m.getTotalVertices() > 0);
    parts.forEach((m) => wheelParts.add(m));
    // Brake calipers turn with steering but must not spin with the wheel.
    const calipers = parts.filter((m) => /BrakePad/.test(m.name));
    const spinning = parts.filter((m) => !calipers.includes(m));
    const merged = mergeParts(spinning, true);
    merged.bakeTransformIntoVertices(fix);
    merged.name = `${w.name}_mesh`;
    merged.setParent(w.spin);
    meshes.push(merged);
    if (calipers.length) {
      const c = mergeParts(calipers, true);
      c.bakeTransformIntoVertices(fix);
      c.name = `${w.name}_caliper`;
      c.setParent(w.steer);
      meshes.push(c);
    }
  }
  // The steering wheel inside the cabin gets its own pivot so it can turn.
  // It spins around its own local Y axis (the steering column).
  let steeringPivot = null;
  let steeringAxis = null;
  const steeringRim = scene.getMeshByName("InteriorSteeringWheel01");
  if (steeringRim) {
    const parts = ["InteriorSteeringEmblem", "InteriorSteeringWheel01", "InteriorSteeringWheel02", "InteriorSteeringWheel03", "InteriorSteeringWheel04"]
      .map((n) => scene.getMeshByName(n))
      .filter((m) => m && m.getTotalVertices() > 0);
    const wm = steeringRim.computeWorldMatrix(true);
    steeringAxis = Vector3.TransformNormal(Vector3.Up(), wm).normalize();
    steeringPivot = new TransformNode("steeringPivot", scene);
    steeringPivot.parent = body;
    steeringPivot.position = steeringRim.getAbsolutePosition().clone();
    steeringPivot.rotationQuaternion = Quaternion.Identity();
    const merged = mergeParts(parts, true);
    merged.name = "car_steeringWheel";
    merged.setParent(steeringPivot);
    parts.forEach((m) => wheelParts.add(m));
    meshes.push(merged);
  }

  const byMaterial = new Map();
  for (const m of result.meshes) {
    if (m.getTotalVertices() === 0 || wheelParts.has(m) || !m.material) continue;
    if (!byMaterial.has(m.material)) byMaterial.set(m.material, []);
    byMaterial.get(m.material).push(m);
  }
  const noShadow = /^(Interior|Floormat|Dashboard|Glass)/;
  const shadowMeshes = [...meshes];
  for (const [material, parts] of byMaterial) {
    const merged = mergeParts(parts, false);
    merged.name = `car_${material.name}`;
    merged.material = material;
    merged.setParent(body);
    meshes.push(merged);
    if (!noShadow.test(material.name)) shadowMeshes.push(merged);
  }
  // Throw away the original parts and the glTF hierarchy they lived in.
  for (const w of WHEELS) scene.getTransformNodeByName(w.name)?.dispose();
  gltfRoot.dispose();
  for (const m of meshes) {
    m.isPickable = false;
    m.receiveShadows = true;
  }

  dropSpares(scene);

  // Wheelbase and track from the model itself.
  const fl = wheels[0].rest;
  const rl = wheels[2].rest;
  const fr = wheels[1].rest;
  const geometry = {
    frontZ: fl.z,
    rearZ: rl.z,
    halfTrack: Math.abs(fl.x - fr.x) / 2,
  };

  // Driver's eye: centre seat, behind and above the steering wheel.
  const eye = steeringPivot ? steeringPivot.position.add(new Vector3(0, 0.3, -0.6)) : new Vector3(0, 0.95, 0.2);
  // (Its seats fill the view behind the driver, so looking behind uses the
  // camera on the back; see camera.js.)
  const views = { seesBehind: seesBehind(meshes, eye, 4.6) };
  addTrims(scene, "gt", body, meshes, shadowMeshes);
  return { root, body, wheels, meshes, shadowMeshes, geometry, materials: [...materials], steeringPivot, steeringAxis, eye, views };
}

// The extra details on the outside of a car you drive (trims.js). Put on
// last, after everything has been measured from the car itself.
function addTrims(scene, id, body, meshes, shadowMeshes) {
  const own = meshes.filter((m) => m.isDescendantOf(body));
  const mesh = makeTrims(scene, id, own, trimMaterial(scene), { inverse: body.computeWorldMatrix(true).clone().invert(), own: true });
  mesh.name = "car_Trims";
  mesh.parent = body;
  mesh.isPickable = false;
  mesh.receiveShadows = true;
  meshes.push(mesh);
  shadowMeshes.push(mesh);
}

export function setPaint(car, color) {
  for (const m of car.materials) {
    if (m.name === "Paint 1 Carmine") m.albedoColor = color;
  }
}

export const tmpV = new Vector3();

// --- The downloaded vehicles (tools/prepare-models.mjs, tools/prepare-cars.mjs) ---
// Each one stands on the origin facing +Z: a body in a few parts (paint,
// glass, lights...) and separate wheels named wheel_N. The real cars also have
// an `interior` (seen through the windows; hidden from the driver's seat,
// where the cockpit kit is drawn instead), brake calipers named caliper_N
// (they steer with wheel N but don't spin), and their tail lamps worked out
// already (in the body's glTF extras).

// (The build's stamp on each vehicle file's address: a browser that kept an
// old copy fetches the new one after an upload. The file kind is named, as
// the address no longer ends in it.)
const STAMP = `?v=${typeof __BUILD__ === "undefined" ? "dev" : __BUILD__}`;
const vehicleOptions = {
  pluginExtension: ".glb",
  pluginOptions: { gltf: { createInstances: false, extensionOptions: { KHR_materials_transmission: { enabled: false } } } },
};

// Headlights and tail lights are both drawn on each model's "optics" picture.
// Glowing with that same picture lights each lamp in its own colour at night.
function prepareVehicleMaterials(materials) {
  const lights = [];
  for (const m of materials) {
    if (!(m instanceof PBRMaterial)) continue;
    if (/optic/i.test(m.name)) {
      m.emissiveTexture = m.albedoTexture;
      m.emissiveColor = Color3.Black();
      lights.push(m);
    }
    if (/glass/i.test(m.name)) m.backFaceCulling = false;
  }
  return lights;
}

// From the driver's seat, can you see the road behind through the back of
// the vehicle? Rays from the head (turned and leaning in, as when looking
// behind) towards the back; glass lets them through, anything else blocks.
// A car's back window is clear; a lorry's cab or a bus is a wall. (A real
// car's seats don't count: they are hidden from the driver's seat.)
function seesBehind(meshes, eye, length) {
  const solid = meshes.filter((m) => !/glass/i.test(m.material?.name ?? "") && !/^car_Interior/.test(m.name) && m.getTotalVertices() > 0);
  for (const m of solid) m.computeWorldMatrix(true);
  const from = new Vector3(eye.x * 0.5, eye.y + 0.04, eye.z);
  let open = 0;
  let n = 0;
  for (const yaw of [-0.3, 0, 0.3]) {
    for (const pitch of [-0.1, 0.03]) {
      const ray = new Ray(from, new Vector3(Math.sin(yaw), pitch, -Math.cos(yaw)).normalize(), length + 1);
      n++;
      if (!solid.some((m) => ray.intersectsMesh(m, true).hit)) open++;
    }
  }
  return open / n >= 0.5;
}

// A spot a little above the top of the bonnet, half way between the front
// wheels and the windscreen: found by looking straight down onto the car.
function overBonnet(meshes, geometry, height) {
  const solid = meshes.filter((m) => !/glass/i.test(m.material?.name ?? "") && m.getTotalVertices() > 0);
  for (const m of solid) m.computeWorldMatrix(true);
  const z = geometry.frontZ - 0.5;
  const ray = new Ray(new Vector3(0, height + 2, z), new Vector3(0, -1, 0), height + 3);
  let top = height * 0.6;
  for (const m of solid) {
    const hit = ray.intersectsMesh(m, false);
    if (hit.hit) top = Math.max(top, ray.origin.y - hit.distance);
  }
  return new Vector3(0, top + 0.4, z);
}

// Where a wheel is and how big, for the traffic's (rims.js TrafficWheels).
function wheelSpot(parts) {
  const { min, max } = boundsOf(parts);
  return { x: (min.x + max.x) / 2, y: (min.y + max.y) / 2, z: (min.z + max.z) / 2, r: (max.y - min.y) / 2, w: (max.x - min.x) / 2, front: min.z + max.z > 0 };
}

// Meshes named wheel_N, by wheel. (The big dark car's hubs are wheels of
// their own in its model: they go with the tyre they're in.)
function wheelGroups(parts) {
  const groups = new Map();
  for (const m of parts) {
    const k = /^wheel_(\d+)/.exec(m.name)?.[1];
    if (k === undefined) continue;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(m);
  }
  return groups;
}

// The plain cars' own wheels come off, and one of ours goes on in place of
// each (rims.js). Gives back the car's parts as they are now.
function fitRims(scene, id, parts) {
  const { spots, rest } = takeWheelsOff(parts);
  const material = wheelMaterial(scene);
  const made = spots.map((s, i) => {
    const mesh = makeWheel(scene, rimFor(id), { radius: s.r, half: s.w, left: s.x < 0, material });
    mesh.name = `wheel_${i}`;
    mesh.position.set(s.x, s.y, s.z);
    return mesh;
  });
  return [...rest, ...made];
}

// { spots (where the wheels were), rest (the parts left) }.
function takeWheelsOff(parts) {
  const spots = [];
  const old = [];
  for (const list of wheelGroups(parts).values()) {
    const s = wheelSpot(list);
    old.push(...list);
    const same = spots.findIndex((o) => Math.hypot(o.x - s.x, o.z - s.z) < 0.4);
    if (same < 0) spots.push(s);
    else if (s.r > spots[same].r) spots[same] = s;
  }
  const rest = parts.filter((m) => !old.includes(m));
  for (const m of old) {
    const own = m.material;
    m.dispose(true);
    if (!own || rest.some((p) => p.material === own)) continue;
    // (Some have the body's own picture on them: that stays.)
    for (const t of own.getActiveTextures()) if (!rest.some((p) => p.material?.hasTexture(t))) t.dispose();
    own.dispose();
  }
  return { spots, rest };
}

const boundsOf = (meshes) => {
  const min = new Vector3(Infinity, Infinity, Infinity);
  const max = new Vector3(-Infinity, -Infinity, -Infinity);
  for (const m of meshes) {
    m.computeWorldMatrix(true);
    const bb = m.getBoundingInfo().boundingBox;
    min.minimizeInPlace(bb.minimumWorld);
    max.maximizeInPlace(bb.maximumWorld);
  }
  return { min, max };
};

// The driveable version, in the same shape loadCar gives (so everything that
// works with the concept car works with these).
export async function loadVehicle(scene, id, onProgress) {
  const result = await ImportMeshAsync(`assets/vehicles/${id}.glb${STAMP}`, scene, {
    ...vehicleOptions,
    onProgress: (e) => e.lengthComputable && onProgress?.(e.loaded / e.total),
  });
  const gltfRoot = result.meshes[0];
  const root = new TransformNode("car", scene);
  root.rotationQuaternion = null;
  const body = new TransformNode("carBody", scene);
  body.parent = root;
  gltfRoot.parent = body;
  let parts = result.meshes.filter((m) => m.getTotalVertices() > 0);
  const known = knownLamps(result);
  if (hasRims(id)) parts = fitRims(scene, id, parts);
  const materials = new Set(parts.map((m) => m.material).filter(Boolean));
  const head = prepareVehicleMaterials(materials);
  // Lighter windows on the one you drive, so the view from the driver's seat isn't dark.
  for (const m of materials) if (/glass/i.test(m.name)) m.alpha = Math.min(m.alpha, 0.45);

  // Wheels: one steer node at each wheel's middle, a spin node under it.
  const wheels = [];
  for (const [k, list] of wheelGroups(parts)) {
    const { min, max } = boundsOf(list);
    const c = min.add(max).scale(0.5);
    const steer = new TransformNode("wheelSteer", scene);
    steer.parent = root;
    steer.position = c.clone();
    const spin = new TransformNode("wheelSpin", scene);
    spin.parent = steer;
    for (const m of list) m.setParent(spin);
    wheels.push({ front: c.z > 0, left: c.x < 0, steer, spin, rest: c.clone(), offset: 0, radius: (max.y - min.y) / 2, key: k });
  }
  // Stand the tyres on the ground: the lowest tyre's bottom at the car's own
  // y = 0, where the physics puts the road. (Some models sit a little above
  // or below their origin, so the car looked sunk in, or floating.)
  if (wheels.length) {
    const lift = -Math.min(...wheels.map((w) => w.rest.y - w.radius));
    if (Math.abs(lift) > 0.005 && Math.abs(lift) < 0.5) {
      body.position.y += lift;
      for (const w of wheels) {
        w.rest.y += lift;
        w.steer.position.y += lift;
      }
    }
  }
  // Brake calipers turn with their wheel's steering, but don't spin.
  for (const m of parts) {
    const k = /^caliper_(\d+)/.exec(m.name)?.[1];
    const w = k !== undefined && wheels.find((w) => w.key === k);
    if (w) m.setParent(w.steer);
  }
  // Front left, front right, rear left, rear right first (they follow the ground
  // under those corners); any extra rear wheels after.
  wheels.sort((a, b) => b.front - a.front || b.left - a.left || b.rest.z - a.rest.z);
  for (const w of wheels) w.groundIndex = (w.front ? 0 : 2) + (w.left ? 0 : 1);

  const meshes = [];
  const shadowMeshes = [];
  parts.forEach((m, i) => {
    const inside = /^interior/.test(m.name);
    if (!/^(wheel|caliper)_/.test(m.name)) {
      const mat = m.material?.name ?? "";
      // Named so crash dents work on them (see car/damage.js); the inside isn't dented.
      m.name = inside ? `car_Interior_${i}` : /glass/i.test(mat) ? `car_Glass_${i}` : /optic/i.test(mat) ? `car_Headlight_${i}` : `car_Panel_${i}`;
      m.setParent(body);
    }
    m.isPickable = false;
    m.receiveShadows = true;
    meshes.push(m);
    // (The inside is in the body's shadow anyway.)
    if (!/glass/i.test(m.material?.name ?? "") && !inside && !/^caliper_/.test(m.name)) shadowMeshes.push(m);
  });
  // (The empty glTF nodes the parts hung from go too, or each swap would leave some behind.)
  for (const n of [...result.transformNodes, ...result.meshes]) if (n !== gltfRoot && !parts.includes(n)) n.dispose(true);
  gltfRoot.dispose(true, false);

  const { min, max } = boundsOf(meshes);
  const fronts = wheels.filter((w) => w.front);
  const rears = wheels.filter((w) => !w.front);
  const avg = (list, f) => list.reduce((s, w) => s + f(w), 0) / Math.max(1, list.length);
  const length = max.z - min.z;
  const width = max.x - min.x;
  const height = max.y;
  const geometry = {
    frontZ: fronts.length ? avg(fronts, (w) => w.rest.z) : max.z * 0.62,
    rearZ: rears.length ? avg(rears, (w) => w.rest.z) : min.z * 0.62,
    halfTrack: fronts.length ? avg(fronts, (w) => Math.abs(w.rest.x)) : width * 0.42,
    front: max.z,
    rear: min.z,
    halfWidth: width / 2,
    length,
    height,
  };
  // Where the driver's eyes are, measured from the model's own windows (see
  // car/cabin.js); the old rule of thumb if no windscreen can be found.
  const big = length > 6.2;
  const cockpit = measureCockpit(id, body, meshes, geometry);
  const bonnet = big ? new Vector3(0, height * 0.55, max.z + 0.25) : new Vector3(0, height * 0.8, geometry.frontZ - 0.1);
  // (A real car whose windows can't be told apart, so has no cockpit kit, is
  // driven from just above its bonnet, in front of the windscreen: its own
  // inside would fill the view.)
  const eye = cockpit ? cockpit.eye.clone() : known ? overBonnet(meshes, geometry, height) : new Vector3(0, height * (big ? 0.78 : 0.86), big ? max.z - 1.1 : geometry.frontZ - 1.2);
  if (cockpit && !cockpit.paint) {
    // (Given a moment at most: a plain dark grey will do otherwise.)
    const timeout = new Promise((r) => setTimeout(() => r(null), 1500));
    cockpit.paint = await Promise.race([samplePaint(body, meshes, cockpit), timeout]).catch(() => null);
  }
  const views = {
    bonnet,
    bumper: new Vector3(0, Math.min(0.6, height * 0.3), max.z + 0.15),
    // Looking behind from the bonnet or bumper view: just off the back, facing back.
    rear: new Vector3(0, Math.min(1.4, Math.max(0.8, height * 0.5)), min.z - 0.2),
  };
  // (If not, looking behind from the driver's seat uses that rear view too.)
  views.seesBehind = seesBehind(meshes, eye, length);
  // Where its tail lamps are, for the brake lights.
  const tailLamps = known ?? (await findTailLamps(meshes));
  if (hasTrims(id)) addTrims(scene, id, body, meshes, shadowMeshes);
  return {
    id,
    root,
    body,
    wheels,
    meshes,
    shadowMeshes,
    geometry,
    materials: [...materials],
    steeringPivot: null,
    steeringAxis: null,
    eye,
    cockpit,
    views,
    tailLamps,
    lights: { head, tail: [] },
    wheelRadius: wheels.length ? avg(wheels, (w) => w.radius) : WHEEL_RADIUS,
    chase: { dist: Math.max(1, length / 4.6), height: Math.max(1, height / 1.4) },
  };
}

// The tail lamps tools/prepare-cars.mjs worked out (null for the other vehicles).
function knownLamps(result) {
  for (const n of [...result.transformNodes, ...result.meshes]) {
    const lamps = n.metadata?.gltf?.extras?.tailLamps;
    if (lamps) return lamps;
  }
  return null;
}

// The traffic version: the whole vehicle as one mesh (one piece per material),
// ready to be drawn many times at once. Also gives its size. `file` is a
// lighter copy where there is one (the real cars' <id>_lod).
export async function loadVehicleLod(scene, id, file = id) {
  const result = await ImportMeshAsync(`assets/vehicles/${file}.glb${STAMP}`, scene, vehicleOptions);
  const gltfRoot = result.meshes[0];
  let parts = result.meshes.filter((m) => m.getTotalVertices() > 0);
  // (The plain cars' wheels are drawn separately: rims.js.)
  let wheels = null;
  const whole = boundsOf(parts);
  if (hasRims(id)) {
    const off = takeWheelsOff(parts);
    wheels = off.spots;
    parts = off.rest;
  }
  const materials = new Set(parts.map((m) => m.material).filter(Boolean));
  const lights = prepareVehicleMaterials(materials);
  const { min, max } = whole;
  const tailLamps = knownLamps(result) ?? (await findTailLamps(parts));
  let carry = null;
  if (hasTrims(id)) {
    const trims = trafficTrims(scene, id, parts);
    carry = trims.metadata?.carry ?? null;
    trims.metadata = null;
    parts.push(trims);
  }
  const mesh = mergeParts(parts, true);
  mesh.name = `traffic_${id}`;
  gltfRoot.dispose();
  parts.find((m) => m.name === "trims")?.dispose();
  mesh.isPickable = false;
  return { mesh, lights, length: max.z - min.z, halfWidth: (max.x - min.x) / 2, height: max.y, centreZ: (min.z + max.z) / 2, tailLamps, wheels, carry };
}
