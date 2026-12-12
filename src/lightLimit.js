import { PBRMaterial, StandardMaterial } from "@babylonjs/core";

// How many lights a surface may be lit by at once: the most that ever reach
// one (a person in a shop).
export const MOST_LIGHTS = 6;

// Babylon's loader raises this on every material, each time a model loads, to
// the number of lights in the whole game (one for every room of the house:
// 21), and each surface's drawing code is then prepared for all of those. That
// was most of the time the game took to start. So here it is the same for
// every surface, whatever it is set to: surfaces that differ only in this
// would each need their own drawing code too.
for (const type of [PBRMaterial, StandardMaterial]) {
  const own = Object.getOwnPropertyDescriptor(type.prototype, "maxSimultaneousLights");
  if (!own?.set) {
    console.warn("Lights per surface can't be limited");
    continue;
  }
  Object.defineProperty(type.prototype, "maxSimultaneousLights", {
    ...own,
    set() {
      own.set.call(this, MOST_LIGHTS);
    },
  });
}
