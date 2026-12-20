import { Color3, DynamicTexture, Matrix, Mesh, PBRMaterial, Quaternion, Texture, Vector3, VertexData } from "@babylonjs/core";
import { ROAD_HALF_WIDTH, TOWNS } from "./layout.js";

// Big candy canes down both sides of each town's main street, at the kerb
// between the street lamps and the Christmas trees: red and white stripes
// twisting round, the hook turned away from the road (so from the road,
// looking along the street, each one shows its J).
//
// One cane, drawn many times over (thin instances: one draw per country).

const H = 2.3; // height to the top of the hook
const R = 0.1; // the stick's radius
const HOOK = 0.3; // the hook's radius (to the stick's middle)
const STEP = 16; // metres along the street between canes
const KERB = ROAD_HALF_WIDTH + 0.9; // out from the street's middle line
const PITCH = 0.42; // metres along the cane for one turn of the stripes

// The stripes: diagonal, so wrapped round the cane they twist. (u round the
// cane, v along it, a turn every PITCH metres: the colour goes by u + v.)
function stripeTexture(scene) {
  const N = 128;
  const t = new DynamicTexture("candyStripes", { width: N, height: N }, scene, true);
  const c = t.getContext();
  const img = c.createImageData(N, N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const f = (x / N + y / N) % 1;
      const red = f < 0.3 || (f > 0.52 && f < 0.6);
      img.data.set(red ? [214, 18, 28, 255] : [246, 243, 236, 255], (y * N + x) * 4);
    }
  }
  c.putImageData(img, 0, 0);
  t.update(false);
  t.wrapU = Texture.WRAP_ADDRESSMODE;
  t.wrapV = Texture.WRAP_ADDRESSMODE;
  t.anisotropicFilteringLevel = 4;
  return t;
}

// The cane as one mesh.
function caneMesh(scene) {
  // Its middle line, in the y-z plane: up the stick, over the hook and a little way down.
  const pts = [];
  const top = H - HOOK - R;
  for (let k = 0; k <= 10; k++) pts.push([0, -0.15 + ((top + 0.15) * k) / 10]);
  for (let k = 1; k <= 24; k++) {
    const a = Math.PI - (Math.PI * k) / 24;
    pts.push([HOOK + HOOK * Math.cos(a), top + HOOK * Math.sin(a)]);
  }
  for (let k = 1; k <= 3; k++) pts.push([2 * HOOK, top - 0.06 * k]);

  const SIDES = 14;
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  let s = 0; // distance along the middle line
  pts.forEach(([z, y], i) => {
    if (i) s += Math.hypot(z - pts[i - 1][0], y - pts[i - 1][1]);
    const [pz, py] = pts[Math.max(0, i - 1)];
    const [nz, ny] = pts[Math.min(pts.length - 1, i + 1)];
    const tl = Math.hypot(nz - pz, ny - py);
    const tz = (nz - pz) / tl;
    const ty = (ny - py) / tl;
    // Round it: across (x) and the in-plane normal (-ty, tz) in (z, y).
    for (let j = 0; j <= SIDES; j++) {
      const f = (j / SIDES) * Math.PI * 2;
      const nx = Math.cos(f);
      const nn = Math.sin(f);
      const n = [nx, nn * tz, -nn * ty];
      positions.push(n[0] * R, y + n[1] * R, z + n[2] * R);
      normals.push(...n);
      uvs.push(j / SIDES, s / PITCH);
    }
  });
  const ring = SIDES + 1;
  for (let i = 0; i < pts.length - 1; i++) {
    for (let j = 0; j < SIDES; j++) {
      const a = i * ring + j;
      const b = a + ring;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  // A round end on the hook: a little cone, white.
  const last = pts.length - 1;
  const tipIdx = positions.length / 3;
  const [ez, ey] = pts[last];
  positions.push(0, ey - R * 0.7, ez);
  normals.push(0, -1, 0);
  uvs.push(0.5, s / PITCH + 0.2);
  for (let j = 0; j < SIDES; j++) indices.push(last * ring + j, tipIdx, last * ring + j + 1);

  const vd = new VertexData();
  vd.positions = positions;
  vd.normals = normals;
  vd.uvs = uvs;
  vd.indices = indices;
  const mesh = new Mesh("candyCane", scene);
  vd.applyToMesh(mesh);
  return mesh;
}

export function buildCandyCanes(scene, world, colliders) {
  const spots = new Map(); // island id -> [{ x, y, z, yaw }]
  for (const t of TOWNS) {
    const { x0, x1, z: sz } = t.street;
    const isl = world.islands.find((i) => i.contains((x0 + x1) / 2, sz));
    if (!isl) continue;
    if (!spots.has(isl.def.id)) spots.set(isl.def.id, []);
    const list = spots.get(isl.def.id);
    for (let x = x0 + 18; x < x1 - 6; x += STEP) {
      for (const side of [-1, 1]) {
        const z = sz + side * KERB;
        if (world.network.isNearMeeting(x, z, 20) || world.getRoadDistance(x, z) < KERB - 0.4 || !world.isClear(x, z) || colliders.resolveCircle(x, z, 0.6)) continue;
        // (Hook away from the road: the cane's +z points out to the pavement.)
        list.push({ x, y: world.getHeight(x, z), z, yaw: side > 0 ? 0 : Math.PI });
        colliders.addCircle(x, z, R + 0.05);
      }
    }
  }

  const base = caneMesh(scene);
  const mat = new PBRMaterial("candyCane", scene);
  mat.albedoColor = new Color3(1, 1, 1);
  mat.albedoTexture = stripeTexture(scene);
  mat.metallic = 0;
  mat.roughness = 0.3;
  base.material = mat;

  const meshes = [];
  const m = new Matrix();
  const q = new Quaternion();
  const one = Vector3.One();
  const pos = new Vector3();
  for (const [id, list] of spots) {
    if (!list.length) continue;
    const buf = new Float32Array(list.length * 16);
    list.forEach((c, k) => {
      Quaternion.RotationYawPitchRollToRef(c.yaw, 0, 0, q);
      pos.set(c.x, c.y, c.z);
      Matrix.ComposeToRef(one, q, pos, m);
      m.copyToArray(buf, k * 16);
    });
    const mesh = base.clone(`candyCanes_${id}`);
    // (Its own copy: thin instances live with the geometry, which clones share.)
    mesh.makeGeometryUnique();
    mesh.thinInstanceSetBuffer("matrix", buf, 16, true);
    mesh.isPickable = false;
    mesh.thinInstanceRefreshBoundingInfo(false);
    mesh.freezeWorldMatrix();
    meshes.push(mesh);
  }
  base.dispose();
  return { meshes, spots, count: [...spots.values()].reduce((s, l) => s + l.length, 0) };
}
