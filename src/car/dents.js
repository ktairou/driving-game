import { MaterialPluginBase } from "@babylonjs/core";

// Dents are drawn by the graphics chip as it draws the car: each one is just
// a place, a push and a size, and the car's own shape is never touched. (They
// used to be bent into the shape itself, which sent the whole body to the
// graphics chip again at every knock, up to 1.8 MB a time. On an iPad that
// sometimes got lost, and the car was left as wheels and a dashboard.)

export const MAX_DENTS = 12; // as many as a car can show at once
// No panel folds in further than this, however many hits. (It was 0.17 m: deep
// enough to push the outside of the car in behind its insides and the parts
// under the paint, so bits of the car looked to vanish after a few bumps.)
export const MAX_DENT = 0.07;

const NONE = new Float32Array(MAX_DENTS * 4);

// Put on each paint, glass and lamp material of the car you drive, from the
// moment it's loaded: switching it on at the first knock would mean a wait for
// new shaders, with the car missing meanwhile.
//
// `dents`: shape -> { at, push } in that part's own space, four numbers a dent:
//   at:   where (x, y, z) and how far it reaches (0: no dent)
//   push: which way and how deep (x, y, z), and how much it tilts the surface
export class Dents extends MaterialPluginBase {
  constructor(material, dents) {
    super(material, "Dents", 220, { DENTS: false });
    this.dents = dents;
    this._enable(true);
  }

  getClassName() {
    return "Dents";
  }

  prepareDefines(defines) {
    defines.DENTS = true;
  }

  getUniforms() {
    return {
      ubo: [
        { name: "dentAt", size: 4, type: "vec4", arraySize: MAX_DENTS },
        { name: "dentPush", size: 4, type: "vec4", arraySize: MAX_DENTS },
      ],
      vertex: `#ifdef DENTS
        uniform vec4 dentAt[${MAX_DENTS}];
        uniform vec4 dentPush[${MAX_DENTS}];
      #endif`,
    };
  }

  bindForSubMesh(ubo, scene, engine, subMesh) {
    // (By shape, so the copy of your car in the replays at home is dented too.)
    const d = this.dents.get(subMesh.getMesh().geometry);
    ubo.updateArray("dentAt", d?.at ?? NONE);
    ubo.updateArray("dentPush", d?.push ?? NONE);
  }

  getCustomCode(shaderType) {
    if (shaderType !== "vertex") return null;
    return {
      CUSTOM_VERTEX_UPDATE_NORMAL: `
        #ifdef DENTS
          vec3 dentMove = vec3(0.0);
          {
            // Metal crumples unevenly, so the depth varies a little from place to place.
            float crumple = 0.85 + 0.15 * fract(sin(dot(position, vec3(7.1, 5.7, 13.3))) * 43758.5453);
            vec3 tilt = vec3(0.0);
            for (int i = 0; i < ${MAX_DENTS}; i++) {
              float reach = dentAt[i].w;
              if (reach <= 0.0) break;
              vec3 off = (position - dentAt[i].xyz) * vec3(1.0, 1.2, 1.0);
              float k = 1.0 - dot(off, off) / (reach * reach);
              if (k <= 0.0) continue;
              dentMove += dentPush[i].xyz * (k * k * crumple);
              #ifdef NORMAL
                // The surface leans toward the middle of the dent, to catch the light.
                tilt += (off - dot(off, normal) * normal) * (dentPush[i].w * k * crumple);
              #endif
            }
            float deep = length(dentMove);
            if (deep > ${MAX_DENT.toFixed(3)}) dentMove *= ${MAX_DENT.toFixed(3)} / deep;
            #ifdef NORMAL
              normalUpdated = normalize(normalUpdated - tilt);
            #endif
          }
        #endif
      `,
      // Only where it's drawn moves. The shadows were drawn from the car as
      // new, so they're looked up as new too, or a dent would shade itself.
      CUSTOM_VERTEX_MAIN_END: `
        #ifdef DENTS
          gl_Position = viewProjection * (worldPos + finalWorld * vec4(dentMove, 0.0));
        #endif
      `,
    };
  }
}
