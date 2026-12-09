import { Texture, PBRMaterial, Color3, DynamicTexture } from "@babylonjs/core";

// The .ktx2 copies (tools/compress-textures.mjs) use a quarter of the graphics
// memory of the .webp originals. They are stored upside down, so they come out
// the same way up as a .webp loaded with invertY.
export function loadTexture(scene, file, { gamma = true, uScale = 1, vScale = 1, aniso = 4, hasAlpha = false } = {}) {
  const t = new Texture(`assets/textures/${file}.ktx2`, scene, false, true, Texture.TRILINEAR_SAMPLINGMODE);
  t.gammaSpace = gamma;
  t.uScale = uScale;
  t.vScale = vScale;
  t.anisotropicFilteringLevel = aniso;
  t.hasAlpha = hasAlpha;
  return t;
}

// A Poly Haven style surface: colour + OpenGL normal + ARM (ao, roughness, metal).
export function surfaceMaterial(scene, name, set, { tile = 1, tint = null, bump = 1, roughness = 1 } = {}) {
  const m = new PBRMaterial(name, scene);
  m.albedoTexture = loadTexture(scene, `${set}_color`, { uScale: tile, vScale: tile });
  m.bumpTexture = loadTexture(scene, `${set}_normal`, { gamma: false, uScale: tile, vScale: tile });
  m.bumpTexture.level = bump;
  m.metallicTexture = loadTexture(scene, `${set}_arm`, { gamma: false, uScale: tile, vScale: tile });
  m.useAmbientOcclusionFromMetallicTextureRed = true;
  m.useRoughnessFromMetallicTextureGreen = true;
  m.useMetallnessFromMetallicTextureBlue = true;
  m.metallic = 1;
  m.roughness = roughness;
  if (tint) m.albedoColor = tint;
  return m;
}

export function plainMaterial(scene, name, color, { metallic = 0, roughness = 0.6 } = {}) {
  const m = new PBRMaterial(name, scene);
  m.albedoColor = color;
  m.metallic = metallic;
  m.roughness = roughness;
  return m;
}

export const rgb = (r, g, b) => new Color3(r, g, b);

// Clean block paving for the bright look (look.js): bricks 20 x 10 cm in
// rows (stretcher bond), each a slightly different shade, thin pale joints.
// One picture covers 2 m.
export function cleanPavers(scene, name, base = [200, 118, 104]) {
  const t = new DynamicTexture(`${name}Tex`, { width: 512, height: 512 }, scene, true, Texture.TRILINEAR_SAMPLINGMODE);
  t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE;
  t.anisotropicFilteringLevel = 4;
  const g = t.getContext();
  g.fillStyle = "rgb(214, 196, 180)";
  g.fillRect(0, 0, 512, 512);
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const bw = 512 / 10;
  const bh = 512 / 20;
  for (let r = 0; r < 20; r++) {
    const off = r % 2 ? bw / 2 : 0;
    for (let c = -1; c < 10; c++) {
      const k = 0.9 + rnd() * 0.16;
      g.fillStyle = `rgb(${base.map((v) => Math.min(255, Math.round(v * k))).join(",")})`;
      const x = c * bw + off;
      for (const dx of [0, 512]) g.fillRect(x + 1.5 + dx - (x + bw > 512 ? 512 : 0), r * bh + 1.5, bw - 3, bh - 3);
    }
  }
  t.update(true);
  const m = new PBRMaterial(name, scene);
  m.albedoTexture = t;
  m.metallic = 0;
  m.roughness = 0.8;
  return m;
}

// A copy of a material. (Its drawn pictures, DynamicTextures, are shared:
// a copy of one would come out blank, and never be ready to draw.)
export function cloneMaterial(m, name) {
  const c = m.clone(name);
  for (const key of ["albedoTexture", "diffuseTexture", "emissiveTexture", "bumpTexture"]) {
    if (!(m[key] instanceof DynamicTexture) || c[key] === m[key]) continue;
    c[key].dispose();
    c[key] = m[key];
  }
  return c;
}

// Smooth, clean tarmac for the bright look (look.js): an even grey with a
// fine speckle, drawn here rather than loaded (no cracks, patches or stains).
export function cleanTarmac(scene, name, base = [92, 95, 101]) {
  const t = new DynamicTexture(`${name}Tex`, { width: 512, height: 512 }, scene, true, Texture.TRILINEAR_SAMPLINGMODE);
  t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE;
  t.anisotropicFilteringLevel = 4;
  const g = t.getContext();
  g.fillStyle = `rgb(${base.join(",")})`;
  g.fillRect(0, 0, 512, 512);
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  // Soft, faint blotches, so a long road isn't one flat colour (drawn wrapped round the edges).
  for (let k = 0; k < 26; k++) {
    const x = rnd() * 512;
    const y = rnd() * 512;
    const r = 40 + rnd() * 90;
    const v = rnd() < 0.5 ? "0,0,0" : "255,255,255";
    for (const dx of [-512, 0, 512])
      for (const dy of [-512, 0, 512]) {
        const grad = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
        grad.addColorStop(0, `rgba(${v},0.035)`);
        grad.addColorStop(1, `rgba(${v},0)`);
        g.fillStyle = grad;
        g.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
      }
  }
  // The stones in it.
  for (let k = 0; k < 9000; k++) {
    const c = (rnd() - 0.5) * 60;
    g.fillStyle = `rgba(${base[0] + c},${base[1] + c},${base[2] + c + 4},0.55)`;
    g.fillRect(rnd() * 512, rnd() * 512, 1 + rnd() * 1.5, 1 + rnd() * 1.5);
  }
  t.update(true);
  const m = new PBRMaterial(name, scene);
  m.albedoTexture = t;
  m.metallic = 0;
  m.roughness = 0.86;
  return m;
}
