import { Constants, Effect, Mesh, ShaderMaterial, VertexData } from "@babylonjs/core";

// Rainbows. One comes out when the rain clears in the daytime (sometimes a
// double one), and now and then on a dry day. It stands across from the sun,
// far off, so it stays ahead of you as you drive, and fades away again.

const FAR = 600; // metres away (just inside the cloud dome, weather.js)
// (Smaller than a real one, 42 degrees: that stands too high to see from
// behind the car.)
const ROUND = (27 * Math.PI) / 180; // how big the bow is, seen from you
const WIDE = (2.5 * Math.PI) / 180; // how wide its band of colours is
const DOWN = (11 * Math.PI) / 180; // its middle is this far below the horizon
const AFTER_RAIN = 110; // seconds it stays after rain
const DRY = 75; // seconds one stays on a dry day
const FIRST = 45; // seconds of dry daylight before the first of those
const GAP = [240, 420]; // and then between one and the next

Effect.ShadersStore.rainbowVertexShader = `
precision highp float;
attribute vec3 position;
attribute vec2 uv;
uniform mat4 worldViewProjection;
varying vec2 vUV;
void main() {
  vUV = uv;
  gl_Position = worldViewProjection * vec4(position, 1.0);
}`;
Effect.ShadersStore.rainbowFragmentShader = `
precision highp float;
varying vec2 vUV;
uniform float strength;
uniform float second;
vec3 band(float x) {
  vec3 red = vec3(0.95, 0.07, 0.05);
  vec3 orange = vec3(1.0, 0.33, 0.03);
  vec3 yellow = vec3(1.0, 0.82, 0.08);
  vec3 green = vec3(0.08, 0.72, 0.14);
  vec3 blue = vec3(0.05, 0.36, 0.95);
  vec3 indigo = vec3(0.16, 0.1, 0.78);
  vec3 violet = vec3(0.5, 0.1, 0.78);
  float s = clamp(x, 0.0, 1.0) * 6.0;
  vec3 c = mix(red, orange, smoothstep(0.0, 1.0, s));
  c = mix(c, yellow, smoothstep(1.0, 2.0, s));
  c = mix(c, green, smoothstep(2.0, 3.0, s));
  c = mix(c, blue, smoothstep(3.0, 4.0, s));
  c = mix(c, indigo, smoothstep(4.0, 5.0, s));
  return mix(c, violet, smoothstep(5.0, 6.0, s));
}
void main() {
  // (The second bow has its colours the other way round, and is fainter.)
  float x = second > 0.5 ? vUV.x : 1.0 - vUV.x;
  float a = smoothstep(0.0, 0.16, vUV.x) * (1.0 - smoothstep(0.84, 1.0, vUV.x));
  a *= 0.82 + 0.18 * sin(vUV.y * 11.0 + 1.0);
  a *= strength * (second > 0.5 ? 0.3 : 0.62);
  if (a < 0.004) discard;
  gl_FragColor = vec4(band(x), a);
}`;

function bow(scene, name, round, wide, second) {
  const P = [];
  const U = [];
  const I = [];
  const n = 72;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI;
    for (const k of [0, 1]) {
      // A ring round the +Z line, then tipped down.
      const r = round + (k - 0.5) * wide;
      const x = Math.sin(r) * Math.cos(a);
      const y0 = Math.sin(r) * Math.sin(a);
      const z0 = Math.cos(r);
      P.push(x * FAR, (y0 * Math.cos(DOWN) - z0 * Math.sin(DOWN)) * FAR, (z0 * Math.cos(DOWN) + y0 * Math.sin(DOWN)) * FAR);
      U.push(k, i / n);
    }
    if (i < n) I.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const mesh = new Mesh(name, scene);
  const d = new VertexData();
  d.positions = P;
  d.uvs = U;
  d.indices = I;
  d.applyToMesh(mesh);
  const m = new ShaderMaterial(name, scene, "rainbow", { attributes: ["position", "uv"], uniforms: ["worldViewProjection", "strength", "second"], needAlphaBlending: true });
  m.alphaMode = Constants.ALPHA_COMBINE;
  m.backFaceCulling = false;
  m.disableDepthWrite = true;
  m.setFloat("second", second ? 1 : 0);
  m.setFloat("strength", 0);
  mesh.material = m;
  mesh.infiniteDistance = true;
  mesh.alwaysSelectAsActiveMesh = true;
  mesh.isPickable = false;
  mesh.alphaIndex = 11; // (over the cloud dome)
  mesh.setEnabled(false);
  return mesh;
}

export class Rainbow {
  constructor(scene) {
    this.one = bow(scene, "rainbow", ROUND, WIDE, false);
    this.two = bow(scene, "rainbow2", ROUND + (5.2 * Math.PI) / 180, WIDE * 1.4, true);
    this.left = 0; // seconds more it stays
    this.double = false;
    this.level = 0; // how strong it is now
    this.wet = false;
    this.next = FIRST;
  }

  // Brings one out.
  show(seconds = AFTER_RAIN, double = Math.random() < 0.5) {
    if (this.level < 0.05) this.double = double;
    this.left = Math.max(this.left, seconds);
    this.next = GAP[0] + Math.random() * (GAP[1] - GAP[0]);
  }

  // `weather` (weather.js), `night` 0 to 1, `sun`: which way the sunlight shines.
  update(dt, weather, night, sun) {
    const { rain, overcast } = weather.cur;
    const clearing = weather.target.rain === 0 && weather.target.flakes === 0 && weather.target.id !== "fog";
    const day = night < 0.25;
    if (rain > 0.6) this.wet = true;
    if (this.wet && clearing && rain < 0.5) {
      this.wet = false;
      if (day) this.show();
    }
    if (day && clearing && !this.wet && this.left <= 0 && weather.target.overcast < 0.6) {
      this.next -= dt;
      if (this.next <= 0) this.show(DRY, Math.random() < 0.25);
    }
    this.left = day && clearing ? Math.max(0, this.left - dt) : 0;
    // (Coming out as the clouds part.)
    const want = this.left > 0 ? 1 - Math.max(0, overcast - 0.55) * 1.6 : 0;
    this.level += (want - this.level) * (1 - Math.exp(-dt * 0.35));
    const on = this.level > 0.02 && !weather.indoors;
    this.one.setEnabled(on);
    this.two.setEnabled(on && this.double);
    if (!on) return;
    const yaw = Math.atan2(sun.x, sun.z);
    for (const m of [this.one, this.two]) {
      m.rotation.y = yaw;
      m.material.setFloat("strength", this.level);
    }
  }
}
