// Hand-placed shape of the world. Units are metres; +x east, +z north.
// Four countries, each its own island, joined to Britain by bridges.

export const SEA_LEVEL = 0;
// Everything below is laid out at a smaller size and then stretched by this
// much (positions and distances only; heights and building sizes stay).
export const WORLD_SCALE = 1.4;
export const WORLD_LIMIT = 2700 * WORLD_SCALE; // invisible fence: the car can't go past this
export const ROAD_LANES = 3; // lanes each way on an ordinary road...
export const ROAD_LANE = 4.3; // ...each this wide
export const ROAD_HALF_WIDTH = ROAD_LANES * ROAD_LANE + 0.6; // (13.5 m: the lanes plus edge space)
// Roads that keep to one lane each way (the ways to the drag strips and the
// race track, and the track itself): `hw` and `lanes` on the road (network.js).
export const NARROW = { hw: 7.5, lanes: 1, lane: 5.7 };
export const ROAD_SAMPLE_STEP = 2;
export const LANE_OFFSET = ROAD_LANE * 1.5; // from the centre line to the middle lane's middle (where self-driving keeps)

// Helper: shift a list of points relative to an island centre.
const at = (cx, cz, pts) => pts.map(([x, z]) => [x + cx, z + cz]);

export const ISLANDS = [
  {
    id: "britain",
    name: "Britain",
    cx: 0,
    cz: 0,
    half: 860, // height grid covers centre ± half
    coast: 770, // rough distance from centre to the shore
    seed: 7,
    climate: "green",
    relief: 1,
    fields: true, // patchwork farmland drawn on the flat ground (terrain.js)
    drive: "left",
    trees: { share: 0.4, firAbove: 30 },
    // One closed loop. The straight run of points at z = 0 is the main street.
    road: [
      [-470, 0], [-380, 0], [-290, 0], [-200, 0], [-110, 0],
      [0, 30], [110, 110], [230, 210], [370, 230], [480, 140],
      [520, -10], [470, -170], [360, -280], [200, -330], [60, -290],
      [-30, -200], [-140, -170], [-280, -230], [-430, -270], [-540, -200],
      [-580, -90], [-550, -20],
    ],
    towns: [
      { name: "Kingsford", cx: -290, cz: 0, hx: 190, hz: 70, street: { x0: -450, x1: -140, z: 0 }, style: "british" },
      { name: "Ashby", cx: 245, cz: -212, hx: 150, hz: 60, street: { x0: 110, x1: 385, z: -212 }, style: "british" },
    ],
    // Downloaded models ("model"): `size` is the height to stand them at (or
    // the width, with `fit: "width"`), `yaw` turns them, `plateau: false`
    // stops the ground being levelled under them (things standing in the sea).
    landmarks: [
      { type: "model", model: "bigben", name: "Big Ben", x: -228, z: 24, base: 18, size: 72, yaw: Math.PI },
      { type: "model", model: "stonehenge", name: "Stonehenge", x: -130, z: 200, base: 34, size: 34, fit: "width" },
      // Built in code (londonEye.js), just north of Kingsford, facing its main street.
      { type: "londonEye", name: "London Eye", x: -210, z: 114, base: 64 },
      // Built in code (towerBridge.js): it carries the road to France across
      // the whole sea, from the British shore to the French one, with `pairs`
      // pairs of towers along it. x, z put the map label at its middle (the
      // game also moves them onto the road there).
      { type: "towerBridge", name: "Tower Bridge", road: "toFrance", pairs: 3, x: 1047, z: 0, base: 70, plateau: false, sea: true },
      // Built in code (wonders.js): famous places from all over the world, two or three in each country.
      { type: "wonder", kind: "tajMahal", name: "Taj Mahal", x: 800 / WORLD_SCALE, z: 305 / WORLD_SCALE, base: 84, clear: 94 },
      { type: "wonder", kind: "colosseum", name: "Colosseum", x: 100 / WORLD_SCALE, z: -795 / WORLD_SCALE, base: 84 },
    ],
  },
  {
    id: "france",
    name: "France",
    cx: 1950,
    cz: 0,
    half: 720,
    coast: 640,
    seed: 21,
    climate: "green",
    relief: 0.6,
    fields: true,
    drive: "right",
    trees: { share: 0.22, firAbove: 60 },
    road: at(1950, 0, [
      [-450, 0], [-360, 60], [-260, 60], [-160, 60], [-60, 60], [40, 60], [140, 60],
      [290, 40], [420, -60], [400, -220], [250, -330], [50, -370],
      [-150, -310], [-320, -210], [-440, -100],
    ]),
    towns: [
      { name: "Paris", cx: 1950 - 60, cz: 60, hx: 230, hz: 70, street: { x0: 1950 - 250, x1: 1950 + 130, z: 60 }, style: "paris" },
      { name: "Belleville", cx: 2075, cz: 300, hx: 140, hz: 55, street: { x0: 1960, x1: 2190, z: 300 }, style: "paris" },
    ],
    landmarks: [
      { type: "model", model: "eiffel", name: "Eiffel Tower", x: 1950 + 60, z: -170, base: 76, size: 190 },
      { type: "model", model: "arc", name: "Arc de Triomphe", x: 2150, z: 130, base: 34, size: 40 },
      { type: "model", model: "notredame", name: "Notre-Dame", x: 1780, z: -60, base: 60, size: 55, fit: "length" },
      { type: "model", model: "montstmichel", name: "Mont-Saint-Michel", x: 1600, z: 632, base: 120, size: 190, fit: "length", plateau: false, sea: true },
      { type: "wonder", kind: "leaningTower", name: "Leaning Tower of Pisa", x: 2657 / WORLD_SCALE, z: -725 / WORLD_SCALE, base: 56 },
      { type: "wonder", kind: "operaHouse", name: "Sydney Opera House", x: 3365 / WORLD_SCALE, z: 610 / WORLD_SCALE, base: 96, turn: 2.35 },
    ],
  },
  {
    id: "egypt",
    name: "Egypt",
    cx: 0,
    cz: -1950,
    half: 720,
    coast: 640,
    seed: 33,
    climate: "desert",
    relief: 0.35,
    drive: "right",
    trees: { share: 0.03, firAbove: 999 },
    road: at(0, -1950, [
      [-200, 440], [-100, 440], [0, 440], [100, 440], [200, 440],
      [360, 350], [450, 140], [410, -110], [260, -300], [50, -390],
      [-160, -350], [-340, -230], [-440, -30], [-390, 210], [-300, 380],
    ]),
    towns: [
      { name: "Al Nahr", cx: 0, cz: -1950 + 440, hx: 230, hz: 60, street: { x0: -190, x1: 190, z: -1950 + 440 }, style: "desert" },
      { name: "Al Wadi", cx: -285, cz: -1925, hx: 125, hz: 55, street: { x0: -390, x1: -180, z: -1925 }, style: "desert" },
    ],
    landmarks: [
      { type: "pyramid", name: "Pyramids", x: 70, z: -1950 + 10, base: 140, height: 92 },
      { type: "pyramid", x: -95, z: -1950 - 115, base: 110, height: 72 },
      { type: "pyramid", x: -185, z: -1950 - 205, base: 60, height: 40 },
      { type: "model", model: "abusimbel", name: "Abu Simbel", x: 250, z: -1700, base: 50, size: 45, fit: "width" },
      { type: "wonder", kind: "skyTower", name: "Burj Khalifa", x: 645 / WORLD_SCALE, z: -3262 / WORLD_SCALE, base: 88 },
      { type: "wonder", kind: "stBasils", name: "St Basil's Cathedral", x: 575 / WORLD_SCALE, z: -2155 / WORLD_SCALE, base: 62 },
    ],
  },
  {
    id: "usa",
    name: "USA",
    cx: -1950,
    cz: 0,
    half: 720,
    coast: 640,
    seed: 45,
    climate: "green",
    relief: 0.8,
    drive: "right",
    trees: { share: 0.35, firAbove: 20 },
    road: at(-1950, 0, [
      [450, 0], [430, 160], [340, 300], [200, 330], [70, 330], [-60, 330], [-190, 330],
      [-330, 260], [-440, 60], [-400, -160], [-260, -330], [-200, -370], [-100, -370], [0, -370], [100, -370],
      [170, -345], [330, -230], [430, -100],
    ]),
    towns: [
      { name: "Downtown", cx: -1950, cz: 330, hx: 230, hz: 80, street: { x0: -1950 - 180, x1: -1950 + 190, z: 330 }, style: "city" },
      { name: "Springfield", cx: -2000, cz: -370, hx: 150, hz: 55, street: { x0: -2130, x1: -1870, z: -370 }, style: "city" },
    ],
    landmarks: [
      { type: "model", model: "liberty", name: "Statue of Liberty", x: -1440, z: 330, base: 40, size: 70 },
      { type: "model", model: "empirestate", name: "Empire State Building", x: -2050, z: 278, base: 44, size: 190 },
      { type: "model", model: "rushmore", name: "Mount Rushmore", x: -2250, z: 100, base: 80, size: 150, fit: "width", hill: { h: 45, r: 150, dz: -100 } },
      // High on the north face of a hill south of Springfield (the hill is raised for it).
      { type: "hollywood", name: "Hollywood sign", x: -2850 / 1.4, z: -300 / 1.4, base: 110, plateau: false, hill: { h: 55, r: 170, dz: 45 } },
      { type: "wonder", kind: "redeemer", name: "Christ the Redeemer", x: -3330 / WORLD_SCALE, z: 500 / WORLD_SCALE, base: 40, plateau: false, hill: { h: 46, r: 135 } },
      { type: "wonder", kind: "steppedPyramid", name: "Chichen Itza", x: -2440 / WORLD_SCALE, z: -165 / WORLD_SCALE, base: 66 },
      { type: "wonder", kind: "stoneHeads", name: "Easter Island heads", x: -2205 / WORLD_SCALE, z: 605 / WORLD_SCALE, base: 44 },
    ],
  },
];

// More roads inside each country. Each end joins an existing road (the
// nearest one built before it); a road may also cross a town's main street.
export const EXTRA_ROADS = [
  // Britain: a long northern road that runs through town, a road down the
  // middle, and one from the east that meets it.
  { id: "britainNorth", island: "britain", points: [[-280, -230], [-285, -150], [-290, -60], [-290, 0], [-290, 60], [-280, 140], [-230, 250], [-120, 340], [40, 380], [200, 350], [320, 290], [370, 230]] },
  { id: "britainMiddle", island: "britain", points: [[0, 30], [20, -60], [50, -160], [60, -290]] },
  { id: "britainEast", island: "britain", points: [[480, 140], [380, 60], [260, -20], [150, -90], [52, -125]] },
  { id: "britainSouth", island: "britain", points: [[56, -205], [90, -212], [160, -212], [240, -212], [320, -212], [390, -212], [428, -212]] },
  // France: an avenue through Paris and past the iron tower, and a road from the west.
  { id: "franceAvenue", island: "france", points: [[2240, 40], [2290, 160], [2240, 280], [2180, 300], [2100, 300], [2020, 300], [1940, 300], [1890, 250], [1880, 180], [1910, 60], [1910, -100], [1920, -250], [2000, -370]] },
  { id: "franceWest", island: "france", points: [[1630, -210], [1750, -180], [1860, -160], [1910, -150]] },
  // Egypt: a road out to the pyramids, and a desert road that meets it.
  { id: "egyptPyramids", island: "egypt", points: [[-60, -1510], [-50, -1700], [-10, -1850], [-20, -1980], [60, -2100], [150, -2210], [260, -2250]] },
  { id: "egyptDesert", island: "egypt", points: [[-440, -1980], [-400, -1928], [-330, -1925], [-250, -1925], [-170, -1925], [-90, -1900], [-20, -1862]] },
  // USA: two streets south from downtown, and a coast road to the north.
  { id: "usaSouth", island: "usa", points: [[-2010, 330], [-2010, 150], [-1950, 0], [-1850, -150], [-1800, -350]] },
  { id: "usaEast", island: "usa", points: [[-1830, 330], [-1800, 180], [-1650, 60], [-1520, -100]] },
  { id: "usaCoast", island: "usa", points: [[-1610, 300], [-1700, 450], [-1950, 500], [-2200, 450], [-2280, 260]] },
];

// Roads that join Britain to the other countries. Where they cross water
// they become bridges. The USA one is a big red suspension bridge; the road to
// France crosses the sea on Tower Bridge (see the landmark above), from shore
// to shore.
export const CONNECTORS = [
  // Each starts and ends on a loop road's centre line (a T-junction).
  { id: "toFrance", from: "britain", to: "france", bridge: "beam", points: [[520, -10], [640, -6], [780, 0], [1050, 0], [1320, 0], [1440, 0], [1500, 0]] },
  { id: "toEgypt", from: "britain", to: "egypt", bridge: "beam", points: [[200, -330], [204, -450], [196, -640], [150, -900], [70, -1180], [30, -1400], [10, -1470], [0, -1510]] },
  { id: "toUSA", from: "britain", to: "usa", bridge: "suspension", points: [[-580, -90], [-690, -82], [-820, -60], [-1100, -30], [-1380, -8], [-1460, 0], [-1500, 0]] },
];

// Country roads: two-lane roads that wind between the towns, up into the hills
// and along the coasts. Unlike the roads above they are in world coordinates
// (not stretched by WORLD_SCALE), and they are built after the bridges, so
// each end can join any road above (a T-junction on its centre line; two
// ending at the same point make a crossroads). Their points were checked by
// tools/plan-roads.mjs for grades, bends and clearances.
export const COUNTRY_ROADS = [
  // Britain: over the southern hills from Kingsford's crossroads to the road to
  // Egypt, on round the south-east coast to the east of the loop; a west coast
  // road; and a road over the northern hills.
  { id: "britainHills", island: "britain", points: [[-392.45, -322.16], [-380.92, -355.2], [-373, -412], [-354, -466], [-325, -508], [-285, -539], [-232, -563], [-177, -579], [-122, -590], [-61, -597], [-6, -600], [45, -606], [94, -623], [135, -652], [173, -689], [214, -732], [247.93, -778.38], [282.9, -779.85]] },
  { id: "britainSouthEast", island: "britain", points: [[282.9, -779.85], [317.87, -781.33], [370, -754], [420, -728], [469, -697], [516, -666], [561, -638], [609, -609], [657, -577], [699, -541], [735, -499], [760, -450], [773, -397], [775, -342], [770, -291], [758, -237], [744, -186], [743.26, -130.61], [709.75, -120.52]] },
  { id: "britainWest", island: "britain", points: [[-368.89, 264.6], [-401.36, 277.69], [-447, 315], [-494, 345], [-543, 366], [-589, 374], [-642, 369], [-695, 352], [-745, 326], [-789, 294], [-822, 255], [-838, 209], [-839, 164], [-825, 112], [-803, 60], [-776.77, 9.68], [-759.6, -20.82]] },
  { id: "britainNorthHills", island: "britain", points: [[-245.6, 426.34], [-267.26, 453.83], [-310, 486], [-341, 523], [-353, 563], [-343, 603], [-317, 636], [-274, 666], [-223, 688], [-167, 703], [-110, 710], [-52, 711], [5, 706], [61, 693], [116, 674], [164, 652], [212, 624], [252, 590], [281, 552], [310.96, 516.23], [298.96, 483.35]] },
  // A dual carriageway (`dual`: two lanes each way, grass down the middle)
  // round the north-west coast and over the river to the northern hills.
  { id: "britainNorthWest", island: "britain", dual: true, points: [[-839.05, 200], [-868, 204], [-902, 235], [-915, 290], [-905, 350], [-874, 405], [-826, 446], [-765, 470], [-700, 480], [-640, 492], [-585, 514], [-530, 541], [-470, 562], [-410, 571], [-352.5, 565]] },
  // France: a long road round the north and east coasts, a lane from it to
  // Belleville, and a road through the south-west fields.
  { id: "franceNorthCoast", island: "france", points: [[2240.65, 87.46], [2234.6, 121.93], [2253, 177], [2264, 231], [2267, 283], [2263, 329], [2252, 376], [2243, 422], [2248, 467], [2269, 509], [2305, 547], [2346, 579], [2396, 609], [2449, 636], [2503, 659], [2559, 676], [2616, 687], [2675, 693], [2729, 695], [2789, 696], [2848, 694], [2906, 689], [2962, 679], [3018, 661], [3067, 641], [3120, 614], [3172, 585], [3221, 552], [3267, 516], [3309, 474], [3346, 429], [3375, 385], [3398, 333], [3410, 280], [3411, 226], [3401, 171], [3386, 117], [3373, 69], [3361, 19], [3350, -27], [3350.69, -71.48], [3318.31, -84.75]] },
  { id: "franceBelleville", island: "france", points: [[3190.9, 298.52], [3223.84, 310.34], [3277, 300], [3324, 296], [3373.88, 287.77], [3408.31, 294.07]] },
  { id: "franceSouthWest", island: "france", points: [[2149.64, -188.01], [2124.43, -212.29], [2072, -305], [2068, -420], [2125, -515], [2245, -560], [2365, -535], [2456.85, -443.06], [2472.49, -411.75]] },
  // Egypt: desert roads east from the pyramid road, one south from it, and
  // one west past the small pyramids.
  { id: "egyptEast", island: "egypt", points: [[-46.45, -2468.26], [-13.27, -2457.12], [43, -2460], [102, -2459], [157, -2458], [217, -2458], [271, -2459], [331, -2463], [384, -2469], [441, -2481], [492, -2496], [548, -2514], [595.29, -2538.51], [630.03, -2534.23]] },
  { id: "egyptSouthEast", island: "egypt", points: [[251.46, -2458.77], [250.79, -2493.77], [262, -2556], [275, -2612], [296, -2672], [319, -2726], [347, -2784], [374, -2838], [404, -2896], [431, -2948], [457.1, -3008.53], [484.51, -3030.29]] },
  { id: "egyptWest", island: "egypt", points: [[138.43, -3017.33], [110.12, -3037.91], [54, -3057], [-2, -3075], [-59, -3087], [-122, -3095], [-180, -3099], [-238, -3103], [-295, -3111], [-354.09, -3111.45], [-373.8, -3140.38]] },
  // USA: a pass between Mount Rushmore and the Hollywood hill, a cross street
  // north of downtown and a short ridge road south-east.
  { id: "usaPass", island: "usa", points: [[-2624.85, -148.8], [-2653.77, -168.52], [-2760, -100], [-2880, -72], [-3000, -85], [-3120, -122], [-3230, -122], [-3296.41, -104.21], [-3330.21, -113.31]] },
  { id: "usaMidtown", island: "usa", points: [[-2791, 129.9], [-2758.23, 142.18], [-2708, 145], [-2659, 149], [-2606, 153], [-2558, 156], [-2513, 159], [-2466.62, 153.11], [-2446.71, 181.9]] },
  { id: "usaRidge", island: "usa", points: [[-2573.85, -252.49], [-2540.58, -241.62], [-2505, -292], [-2450, -340], [-2404.76, -387.43], [-2384.65, -416.08]] },
];

// Fuel stations: the road (by id) and the sample along it each one stands
// beside. They were picked by searching the roads (stations.js
// searchStations) and are frozen here, so new roads never move them.
export const FUEL_STATIONS = [
  { name: "Kingsford", road: "britain", index: 1696 },
  { name: "Ashby", road: "britainEast", index: 171 },
  { name: "Paris", road: "franceAvenue", index: 851 },
  { name: "Belleville", road: "franceAvenue", index: 496 },
  { name: "Al Nahr", road: "egypt", index: 381 },
  { name: "Al Wadi", road: "egypt", index: 1836 },
  { name: "Downtown", road: "usaSouth", index: 271 },
  { name: "Springfield", road: "usa", index: 1066 },
  { name: "Britain north", road: "britainNorth", index: 526 },
  { name: "Britain west", road: "britainNorth", index: 236 },
  { name: "Britain south", road: "britain", index: 1271 },
  { name: "France west", road: "france", index: 1471 },
  { name: "France south-east", road: "france", index: 806 },
  { name: "France east", road: "france", index: 481 },
  { name: "Egypt south", road: "egypt", index: 1101 },
  { name: "Egypt west", road: "egypt", index: 1481 },
  { name: "Egypt east", road: "egypt", index: 746 },
  { name: "USA north-west", road: "usaCoast", index: 461 },
  { name: "USA north-east", road: "usaCoast", index: 131 },
  { name: "USA east", road: "usa", index: 101 },
];

// Drag strips: { x, z, heading, length } for each strip's start (the back of
// its staging box), its heading (radians, like the car's) and its full length
// in metres, in world coordinates (not stretched by WORLD_SCALE). Where the
// land is tight the run-off is shorter, so `length` varies. `link` is the
// link road's control points, from a point on the public road to where it
// meets the strip: the back of the staging box (`entry: "back"`) or the
// middle of one side of it ("left" / "right", seen driving down the strip).
// Picked by tools/plan-dragstrips.mjs and frozen here, so they never move.
// When the strips went from four lanes to six, Britain's no longer fitted
// (its wider apron reached the wet sand) and was planned again: the same
// ground, run the other way, with a new link road. The others kept their
// place; only each link road's last two points moved, 4 m out to the wider
// strip's edge. The ground shaping in islands.js keeps its crags and cliffs
// well away from them, the same as from roads.
export const DRAG_STRIPS = [
  { id: "britain-north-half", name: "Drag strip · Britain north", island: "britain", x: 881.2, z: 675.08, heading: 4.9567, length: 1135, entry: "left", link: [[603.81, 273.21], [852.84, 644.02], [858.89, 668.28]] },
  { id: "france-south-half", name: "Drag strip · France south", island: "france", x: 2159.85, z: -627.67, heading: 1.6057, length: 1165, entry: "left", link: [[2185.67, -547.31], [2181.13, -591.39], [2180.26, -616.37]] },
  { id: "egypt-south-half", name: "Drag strip · Egypt south", island: "egypt", x: -450.15, z: -3398.33, heading: 1.5359, length: 1135, entry: "left", link: [[-430.88, -3096.55], [-431.45, -3360.65], [-430.58, -3385.64]] },
  { id: "usa-south-half", name: "Drag strip · USA south", island: "usa", x: -3200.15, z: -668.33, heading: 1.5359, length: 1165, entry: "left", link: [[-3079.13, -475.35], [-3102.33, -501.56], [-3181.45, -630.65], [-3180.58, -655.64]] },
];

// Every strip's shape (metres): a staging box, the timed half mile and a
// run-off to stop in, six lanes wide. `apron` is how far each side of the
// middle the ground is levelled and kept free of trees (barriers, grandstand,
// flags and lights stand on it). Where the land is tight the run-off may be
// down to 290 m, which the fastest car was tested to stop in.
export const DRAG_STRIP = { stage: 40, run: 805, runoff: 320, lanes: 6, lane: 4, apron: 26 };

// Speed traps: a camera pole beside a long straight road and a white line
// across it. { x, z } is a road sample (world coordinates, not stretched),
// `heading` the road's direction there and `side` which side of it the pole
// stands (1 = right of that direction). Picked by tools/plan-extras.mjs and
// frozen here, so they never move.
export const SPEED_TRAPS = [
  { id: "trap-britain-east", name: "East speed trap", island: "britain", x: 553.85, z: 100.38, heading: -2.2248, side: -1 },
  { id: "trap-britain-north", name: "North speed trap", island: "britain", x: 168.35, z: 520.83, heading: 1.7721, side: -1 },
  { id: "trap-britain-south-east", name: "South-east speed trap", island: "britain", x: 173.18, z: -141.75, heading: -1.9305, side: -1 },
  { id: "trap-britain-east-2", name: "East speed trap 2", island: "britain", x: 654.16, z: -244.21, heading: -2.5799, side: -1 },
  { id: "trap-france-south", name: "South speed trap", island: "france", x: 2591.41, z: -464.21, heading: -1.1888, side: 1 },
  { id: "trap-france-south-east", name: "South-east speed trap", island: "france", x: 3046.35, z: -475.69, heading: -1.9291, side: 1 },
  { id: "trap-egypt-south-west", name: "South-west speed trap", island: "egypt", x: -264.26, z: -3202.36, heading: -1.1327, side: 1 },
  { id: "trap-egypt-north-east", name: "North-east speed trap", island: "egypt", x: 554.11, z: -2310.24, heading: 2.6169, side: 1 },
  { id: "trap-egypt-north-west", name: "North-west speed trap", island: "egypt", x: -509.37, z: -2344.1, heading: 0.4191, side: 1 },
  { id: "trap-egypt-east", name: "East speed trap", island: "egypt", x: 617.41, z: -2746.91, heading: -2.9316, side: 1 },
  { id: "trap-usa-east", name: "East speed trap", island: "usa", x: -2181.16, z: -225.43, heading: 0.6531, side: 1 },
  { id: "trap-usa-north", name: "North speed trap", island: "usa", x: -2908.38, z: 690.26, heading: -1.7061, side: 1 },
  { id: "trap-usa-south-west", name: "South-west speed trap", island: "usa", x: -3180.74, z: -376.25, heading: 2.3981, side: 1 },
  { id: "trap-usa-north-2", name: "North speed trap 2", island: "usa", x: -2517.88, z: 682, heading: -1.3738, side: 1 },
];

// Speed cameras on the towns' main streets (70 km/h): the same camera on a
// pole as the speed traps, standing at the pavement's edge, clear of parked
// cars, lamps, flags, bins, bus stops and side streets. They only take
// pictures (no bests). { x, z } is a main-street road sample
// (world coordinates, already stretched), `heading` the road's direction
// there and `side` which side of it the pole stands (1 = right). Picked from
// the kerb spots the street furniture leaves free (streetFurniture.js) and
// frozen here, so they never move.
export const TOWN_CAMERAS = [
  { id: "cam-kingsford-1", town: "Kingsford", island: "britain", x: -496.12, z: 0, heading: 1.5708, side: -1 },
  { id: "cam-kingsford-2", town: "Kingsford", island: "britain", x: -276.12, z: 0, heading: 1.5708, side: 1 },
  { id: "cam-ashby-1", town: "Ashby", island: "britain", x: 287.31, z: -296.8, heading: 1.5708, side: 1 },
  { id: "cam-ashby-2", town: "Ashby", island: "britain", x: 443.31, z: -296.8, heading: 1.5708, side: -1 },
  { id: "cam-paris-1", town: "Paris", island: "france", x: 2558.3, z: 84, heading: 1.5708, side: 1 },
  { id: "cam-paris-2", town: "Paris", island: "france", x: 2756.3, z: 84, heading: 1.5708, side: -1 },
  { id: "cam-belleville-1", town: "Belleville", island: "france", x: 2855.52, z: 420, heading: -1.5708, side: 1 },
  { id: "cam-belleville-2", town: "Belleville", island: "france", x: 2925.52, z: 420, heading: -1.5708, side: -1 },
  { id: "cam-al-nahr-1", town: "Al Nahr", island: "egypt", x: -132.67, z: -2114, heading: 1.5708, side: 1 },
  { id: "cam-al-nahr-2", town: "Al Nahr", island: "egypt", x: 111.33, z: -2114, heading: 1.5708, side: -1 },
  { id: "cam-al-wadi-1", town: "Al Wadi", island: "egypt", x: -431.96, z: -2694.67, heading: 1.568, side: -1 },
  { id: "cam-al-wadi-2", town: "Al Wadi", island: "egypt", x: -365.96, z: -2694.96, heading: 1.5754, side: 1 },
  { id: "cam-downtown-1", town: "Downtown", island: "usa", x: -2759.88, z: 462, heading: -1.5708, side: -1 },
  { id: "cam-downtown-2", town: "Downtown", island: "usa", x: -2625.88, z: 462.02, heading: -1.5777, side: 1 },
  { id: "cam-springfield-1", town: "Springfield", island: "usa", x: -2848.61, z: -518, heading: 1.5708, side: -1 },
  { id: "cam-springfield-2", town: "Springfield", island: "usa", x: -2738.61, z: -518, heading: 1.5708, side: 1 },
];

// Street races, from a start gate near one landmark to a finish near another.
// { x, z, heading } is the gate (a road sample, facing the way the race goes);
// the route runs from `start` (behind the gate, past the start grid) by way
// of `via` to `finish`, and the other cars carry on to `runout` so they cross
// the line at speed. `length` is the race in metres. Picked by
// tools/plan-extras.mjs and frozen here. (The Navigator finds the route when
// a race starts, so two of them now take the country roads, and are shorter;
// the Statue of Liberty race now comes to its finish from the south, so its
// run-out was moved on past the finish that way.)
export const STREET_RACES = [
  { id: "street-big-ben", name: "Big Ben to Stonehenge", island: "britain", x: -403.46, z: -138.36, heading: 3.0827, start: [-405.07, -108.4], via: [[721.29, -73.95]], finish: [-346.8, 311.64], runout: [-401.61, 145.39], length: 2978 },
  { id: "street-stonehenge", name: "Stonehenge to Tower Bridge", island: "britain", x: -99.1, z: 9.42, heading: -1.782, start: [-69.94, 16.47], via: [[-727.81, -310.12]], finish: [724.93, 41.47], runout: [624.44, 254.28], length: 2902 },
  { id: "street-eiffel-tower", name: "Eiffel Tower to Notre-Dame", island: "france", x: 2673.73, z: -128.8, heading: -0.0158, start: [2674.37, -158.8], via: [[3328.9, -179.3]], finish: [2515.62, -239.42], runout: [2282, -294], length: 2242 },
  { id: "street-pyramids", name: "Pyramids to Abu Simbel", island: "egypt", x: -25.55, z: -2688.65, heading: -2.9505, start: [-19.7, -2659.23], via: [[-231.35, -3216.96]], finish: [494.67, -2230.15], runout: [286.38, -2115.73], length: 2796 },
  { id: "street-statue-of-liberty", name: "Statue of Liberty to Mount Rushmore", island: "usa", x: -2201.29, z: 366.74, heading: -0.638, start: [-2184.37, 341.97], via: [[-2352.46, 452.8], [-2614.96, -163.84]], finish: [-3318.82, 174.41], runout: [-3159.38, 391.17], length: 2400 },
  { id: "street-empire-state-building", name: "Empire State Building to Hollywood sign", island: "usa", x: -2813.71, z: 208.59, heading: -0.194, start: [-2806.94, 179.37], via: [[-2640.84, 697.27]], finish: [-2834.61, -518], runout: [-2594.79, -518.76], length: 3352 },
  // (Lap races on the race tracks, RACE_TRACKS above: three times round.)
  { id: "track-egypt-3", name: "Desert Circuit · 3 laps", island: "egypt", x: 151.27, z: -2368.53, heading: 1.5609, start: [121.27, -2368.55], via: [[241.58, -2245.07], [44.86, -2196.22], [121.27, -2368.55], [241.58, -2245.07], [44.86, -2196.22], [121.27, -2368.55], [241.58, -2245.07], [44.86, -2196.22]], finish: [159.27, -2368.43], runout: [319.32, -2331.67], length: 2990 },
];

// Britain's main roads are A roads: their numbers, on the signs, the map and
// the sat nav (`ref` on a road).
export const ROAD_NUMBERS = {
  britain: "A1",
  britainNorth: "A2",
  britainMiddle: "A3",
  britainEast: "A4",
  britainSouth: "A5",
  toFrance: "A20",
  toEgypt: "A23",
  toUSA: "A40",
  britainHills: "A30",
  britainSouthEast: "A27",
  britainWest: "A49",
  britainNorthHills: "A68",
  britainNorthWest: "A14",
};

// Roundabouts (world/roundabouts.js): where roads meet out in the country,
// at these points (each where one or two roads end on another), a ring
// round a grass island. Two in each country, on gentle ground, well clear of
// towns, fuel stations, speed cameras and the street races.
export const ROUNDABOUTS = [
  { x: -392, z: -322 }, // Britain: the main road, a road north and the hill road
  { x: 283, z: -780 }, // Britain: the road to Egypt, the hill road and the south-east road
  { x: 2800, z: -518 }, // France: the main road and the avenue
  { x: 3408, z: 294 }, // France: the north coast road and the road to Belleville
  { x: 485, z: -3030 }, // Egypt: the main road and the south-east road
  { x: 630, z: -2534 }, // Egypt: the main road and the east road
  { x: -2128, z: -141 }, // USA: the main road and the east road
  { x: -2385, z: -416 }, // USA: the main road and the ridge road
];

// Your house (world/home.js): the road and the sample along it that its plot
// stands beside. Found by home.js searchHome and frozen here.
export const HOME = { road: "britainNorthHills", index: 302 };

// Race tracks: a closed loop of road of its own (`points`, in world
// coordinates, joined up end to start) with a short `link` from a public road
// to it. No traffic drives on them. Places found by tools/plan-track.mjs
// (clear of every road, town, landmark, station and strip, on gentle ground)
// and frozen here. Each has a lap race in STREET_RACES below (made by
// tools/plan-track.mjs --race), run the way the points go.
export const RACE_TRACKS = [
  { id: "track-egypt", name: "Desert Circuit", island: "egypt", points: [[31.6, -2363.1], [101.6, -2368.1], [181.6, -2368.1], [261.6, -2365.6], [311.6, -2343.1], [326.6, -2298.1], [301.6, -2255.6], [251.6, -2243.1], [206.6, -2263.1], [171.6, -2293.1], [131.6, -2288.1], [116.6, -2248.1], [141.6, -2208.1], [101.6, -2183.1], [41.6, -2198.1], [1.6, -2243.1], [-8.4, -2308.1], [1.6, -2348.1]], link: [[97.3, -2114], [94.5, -2182.6]] },
];

// Airports (airports.js), in metres, not stretched. The runway runs along x
// from x0 to x1 at z = rz; everything else is on its `side` (+1: north of it,
// -1: south), the terminal's middle at x = tx. `h`: the height of its level
// ground. `road`: the road past its front doors, from a public road and back.
export const AIRPORT = { road: 134, apron: 54, depth: 148, margin: 45, half: 22 };
export const AIRPORTS = [
  { id: "airport-britain", name: "Kingsford Airport", city: "Kingsford", island: "britain", x0: -830, x1: -110, rz: -806, side: 1, tx: -275, h: 20,
    road: [[-331, -501], [-375, -540], [-400, -590], [-392, -640], [-355, -672], [-275, -672], [-190, -672], [-140, -655], [-114, -625], [-112, -591]] },
  { id: "airport-france", name: "Paris Airport", city: "Paris", island: "france", x0: 2740, x1: 3460, rz: 915, side: -1, tx: 2900, h: 7,
    road: [[2815, 695], [2805, 740], [2818, 772], [2850, 781], [2900, 781], [2950, 781], [2985, 770], [2998, 735], [2990, 671]] },
  { id: "airport-egypt", name: "Al Nahr Airport", city: "Al Nahr", island: "egypt", x0: -800, x1: -80, rz: -1815, side: -1, tx: -130, h: 7,
    road: [[-212, -2039], [-212, -1990], [-203, -1958], [-172, -1949], [-130, -1949], [-88, -1949], [-57, -1958], [-48, -1990], [-48, -2039]] },
  { id: "airport-usa", name: "Downtown Airport", city: "Downtown", island: "usa", x0: -3150, x1: -2430, rz: 915, side: -1, tx: -2798, h: 12,
    road: [[-2861, 696], [-2868, 740], [-2856, 772], [-2826, 781], [-2798, 781], [-2768, 781], [-2742, 770], [-2732, 740], [-2736, 700]] },
];

// Volcanoes (volcanoes.js), in metres, not stretched: each one's middle, the
// height of the level ground round it, and the road that goes round it from a
// public road and back. VOLCANO: how far out the cone, its crater's rim and the
// level ground reach, and how tall it is.
export const VOLCANO = { cone: 132, rim: 23, height: 92, crater: 17, level: 178, margin: 48 };
export const VOLCANOES = [
  { id: "volcano-britain", name: "Mount Ember", island: "britain", x: 578, z: 556, h: 26,
    road: [[365, 456], [428, 531], [428, 581], [444, 627], [474, 666], [514, 694], [562, 707], [611, 704], [657, 686], [694, 654], [719, 612], [730, 564], [724, 515], [704, 470], [670, 435], [626, 412], [578, 404], [529, 412], [464, 392]] },
  { id: "volcano-france", name: "Mont Flamme", island: "france", x: 2126, z: 630, h: 8,
    road: [[2248, 465], [2179, 488], [2131, 478], [2083, 484], [2039, 505], [2004, 539], [1982, 582], [1974, 630], [1982, 678], [2004, 721], [2039, 755], [2083, 776], [2131, 782], [2179, 772], [2221, 748], [2254, 712], [2273, 668], [2278, 619], [2319, 559]] },
  { id: "volcano-egypt", name: "Fire Mountain", island: "egypt", x: -672, z: -3140, h: 9,
    road: [[-499, -3024], [-527, -3093], [-520, -3143], [-529, -3192], [-554, -3236], [-592, -3269], [-638, -3288], [-689, -3291], [-737, -3277], [-778, -3249], [-808, -3208], [-823, -3160], [-821, -3110], [-803, -3063], [-771, -3024], [-728, -2999], [-678, -2988], [-629, -2994], [-550, -2950]] },
  { id: "volcano-usa", name: "Thunder Peak", island: "usa", x: -3368, z: -505, h: 10,
    road: [[-3230, -318], [-3315, -363], [-3363, -353], [-3411, -359], [-3456, -381], [-3490, -415], [-3513, -459], [-3520, -507], [-3511, -555], [-3488, -598], [-3452, -632], [-3407, -652], [-3359, -657], [-3311, -646], [-3269, -620], [-3238, -583], [-3219, -537], [-3217, -489], [-3145, -414]] },
];

// Rivers (rivers.js), in metres, not stretched: each from the sea (its first
// point) to its spring. `hw`: half its width. `bridges`: the kind of bridge
// (riverBridges.js) for each road it crosses, in order along that road.
export const RIVERS = [
  { id: "britainRiver", island: "britain", hw: 24,
    points: [[-600, 1010], [-560, 900], [-500, 760], [-440, 600], [-390, 470], [-325, 365], [-200, 375], [-60, 360], [90, 330], [200, 265], [290, 160], [380, 100], [470, 62], [560, 25], [650, 55], [740, 90], [850, 110], [1010, 115]],
    bridges: { britain: [{ kind: "stone" }, { kind: "cable" }], britainNorth: [{ kind: "chain", paint: [0.1, 0.32, 0.2] }], britainEast: [{ kind: "arch", paint: [0.62, 0.1, 0.07] }], britainNorthWest: [{ kind: "cable" }] } },
  { id: "franceRiver", island: "france", hw: 24,
    points: [[1890, 330], [2060, 335], [2150, 335], [2230, 340], [2330, 375], [2420, 440], [2500, 525], [2560, 610], [2600, 690], [2620, 790], [2640, 900]],
    bridges: { franceNorthCoast: [{ kind: "arch", paint: [0.8, 0.84, 0.86] }, { kind: "stone" }] } },
  { id: "franceSouthRiver", island: "france", hw: 22,
    points: [[3440, -930], [3400, -780], [3385, -640], [3300, -520], [3190, -460], [3125, -400], [3080, -310], [3040, -215], [3000, -150]],
    bridges: { france: [{ kind: "royal", paint: [0.35, 0.5, 0.45] }], motorwayFrance: [{ kind: "cable" }] } },
  { id: "nile", island: "egypt", hw: 26,
    points: [[430, -1900], [390, -2020], [368, -2090], [372, -2170], [415, -2290], [430, -2400], [412, -2475], [380, -2580], [330, -2720], [260, -2850], [130, -2880], [10, -2870], [-70, -2820], [-130, -2760]],
    bridges: { egypt: [{ kind: "pharaoh" }], egyptPyramids: [{ kind: "pharaoh" }], egyptEast: [{ kind: "cable" }], egyptSouthEast: [{ kind: "arch", paint: [0.85, 0.6, 0.18] }] } },
  { id: "usaRiver", island: "usa", hw: 20,
    points: [[-1890, 340], [-2050, 345], [-2175, 320], [-2290, 290], [-2400, 285], [-2520, 290], [-2640, 296], [-2740, 304], [-2820, 308], [-2920, 300], [-3040, 285], [-3180, 270], [-3330, 235], [-3450, 240], [-3600, 250]],
    bridges: { usa: [{ kind: "truss", paint: [0.16, 0.36, 0.42] }, { kind: "truss", paint: [0.5, 0.12, 0.07] }], usaSouth: [{ kind: "cable" }], usaEast: [{ kind: "chain", paint: [0.65, 0.12, 0.05] }] } },
];

export const RIVER_DECK = 7; // the lowest a road crosses one (metres above the water)
// Deck heights above the sea. Tower Bridge sits lower, like the real one, so
// the road can climb up to it from the beach within the grade limit.
export const BRIDGE_DECK = { beam: 14, suspension: 22, tower: 9, motorway: 12 };

// Motorways: five lanes each way with a barrier down the middle and a hard
// shoulder at each side (metres across, from the middle out: half the central
// reserve, the lanes, the shoulder). Where one joins an ordinary road it
// narrows to that road's width over `taper` metres, its lanes merging.
export const MOTORWAY = { median: 1.4, lanes: 5, lane: 4.2, shoulder: 3, taper: 200 };

// The motorways themselves: { id, name, island (whose side of the road they
// drive on), points, signs? } in world coordinates (not stretched). Each end
// that comes within 30 m of a road joins it. Built after every other road, so
// adding them never changes the others. The first two cross the sea from the
// USA and from France to Egypt, joining each country's loop road (between
// a junction and a speed trap, at least 75 m from each). The other four run
// through the countryside of each country, over the roads they cross on
// flyovers; their gantry signs say `signs` ([towards the start, towards the
// end]) rather than the country at the other end, which is their own. All
// were checked for bends (no tighter than 375 m away from the ends), climbs
// (5 %), and clearance from every other road (but where they cross it), town,
// landmark, drag strip, fuel station and speed trap, and leave all of those,
// and the ground under the roads they fly over, exactly as they were.
export const MOTORWAYS = [
  { id: "motorwayWest", name: "USA to Egypt", island: "usa", points: [[-2284.09, -337.01], [-2150, -420], [-1950, -560], [-1750, -760], [-1500, -1100], [-1250, -1550], [-1120, -1900], [-1000, -2180], [-860, -2390], [-720, -2510], [-584.54, -2548.63]] },
  { id: "motorwayEast", name: "France to Egypt", island: "france", points: [[3289.73, -308.45], [3380, -380], [3470, -500], [3540, -680], [3555, -900], [3450, -1150], [3150, -1500], [2700, -1900], [2100, -2280], [1400, -2560], [950, -2645], [760, -2656], [631.32, -2654.01]] },
  // USA: across the middle, from the loop's east side (by the bridge to
  // Britain) to its west side (below Mount Rushmore), over two streets.
  { id: "motorwayUSA", name: "USA cross-country", island: "usa", signs: ["Britain", "Mt Rushmore"], points: [[-2102.59, 99.9], [-2130.88, 109.9], [-2208.66, 137.4], [-2509.44, 89.38], [-3061.74, -26.73], [-3283.74, -27.52], [-3320.37, -16.07], [-3349.01, -7.11]] },
  // Britain: through the southern hills, from the hill road out of Kingsford
  // to the south-east coast road, over the road to Egypt.
  { id: "motorwayBritain", name: "Britain southern hills", island: "britain", signs: ["Kingsford", "France"], points: [[-338.35, -491.81], [-308.45, -489.47], [-232.02, -483.51], [-171.04, -482.62], [129.14, -569.43], [401.01, -563.32], [590.12, -489.45], [747.58, -403.68], [773.92, -389.33]] },
  // France: south of Paris and past the Eiffel Tower, from the loop's east
  // side to the south-west fields road, over the avenue and the loop.
  { id: "motorwayFrance", name: "France south of Paris", island: "france", signs: ["Paris", "Britain"], points: [[3225.91, 9.58], [3215.42, -18.52], [3176.2, -123.61], [2878.23, -318.69], [2482.26, -357.29], [2191.89, -402.43], [2091.71, -354.93], [2064.6, -342.08]] },
  // Egypt: through the desert east of the pyramids, from the loop's south
  // side to the east desert road, over the pyramid and south-east roads.
  { id: "motorwayEgypt", name: "Egypt desert", island: "egypt", signs: ["Drag strip", "Abu Simbel"], points: [[-118.09, -3256.36], [-95.23, -3236.93], [-79.99, -3223.98], [259.35, -3025.93], [490.8, -2690.73], [518.9, -2597.75], [510.55, -2530.18], [506.86, -2500.41]] },
];

// Slip roads onto and off the motorways (slips.js layOut says what each
// field is; found with searchSlips and frozen here).
export const SLIPS = [
  { motorway: "motorwayBritain", i: 410, side: 1, e: -1, road: "britainSouthEast", k: 176 },
  { motorway: "motorwayBritain", i: 106, side: 1, e: 1, road: "britainHills", k: 164 },
  { motorway: "motorwayBritain", i: 178, side: -1, e: -1, road: "toEgypt", k: 38 },
  { motorway: "motorwayBritain", i: 466, side: -1, e: -1, road: "britainSouthEast", k: 404 },
  { motorway: "motorwayFrance", i: 386, side: 1, e: 1, road: "franceAvenue", k: 776 },
  { motorway: "motorwayEgypt", i: 362, side: 1, e: 1, road: "egypt", k: 788 },
  { motorway: "motorwayEgypt", i: 226, side: -1, e: 1, road: "egyptPyramids", k: 440 },
  { motorway: "motorwayUSA", i: 474, side: 1, e: 1, road: "usaSouth", k: 104 },
  { motorway: "motorwayUSA", i: 266, side: 1, e: -1, road: "usaMidtown", k: 50 },
  { motorway: "motorwayUSA", i: 192, side: -1, e: 1, road: "usaEast", k: 252, a: 0.3, b: 0.5 },
  { motorway: "motorwayUSA", i: 422, side: -1, e: -1, road: "usaPass", k: 181, a: 0.3, b: 0.5 },
  { motorway: "motorwayFrance", i: 300, side: 1, e: -1, road: "franceAvenue", k: 693, a: 0.42, b: 0.35 },
  { motorway: "motorwayFrance", i: 236, side: -1, e: -1, road: "france", k: 987, a: 0.42, b: 0.35 },
  { motorway: "motorwayFrance", i: 388, side: -1, e: 1, road: "france", k: 1107, a: 0.42, b: 0.35 },
  { motorway: "motorwayEgypt", i: 268, side: 1, e: -1, road: "egyptSouthEast", k: 258, a: 0.42, b: 0.35 },
  { motorway: "motorwayBritain", i: 264, side: 1, e: -1, road: "toEgypt", k: 105, a: 0.6, b: 0.5 },
];

// Where the car starts: west end of Britain's main street, facing east,
// in the left-hand lane (Britain drives on the left).
export const SPAWN = { x: -430, z: LANE_OFFSET, heading: Math.PI / 2 };

// Road works (roadworks.js): one lane of one carriageway coned off.
// { motorway, dir: the carriageway (1: travelling from the motorway's start
// to its end, -1: back), lane: the lane closed (0 by the hard shoulder, 4
// the fast lane; never the middle one, which self-driving uses), from / to:
// where the cones start and stop, in metres from the motorway's start
// (`from` is the one traffic reaches first), signs: [road works, lane
// closed], also in metres from its start }. Kept clear of bridges' ends,
// flyovers, slip roads and the gantry signs.
export const ROADWORKS = [
  { motorway: "motorwayWest", dir: 1, lane: 0, from: 1100, to: 1450, signs: [700, 900] },
  { motorway: "motorwayEast", dir: -1, lane: 4, from: 2500, to: 2200, signs: [2900, 2700] },
  { motorway: "motorwayUSA", dir: -1, lane: 4, from: 600, to: 400, signs: [1000, 880] },
  { motorway: "motorwayFrance", dir: -1, lane: 4, from: 540, to: 350, signs: [760, 640] },
];
// Road works out in the country: the lane by the verge dug up, at sample `at`
// of `road`, for traffic going up its samples. On straight, level stretches
// away from bridges, junctions, towns, fuel stations, speed cameras and the
// street races' starts.
export const COUNTRY_WORKS = [
  { road: "britainWest", at: 171 },
  { road: "britainHills", at: 351 },
  { road: "franceNorthCoast", at: 777 },
  { road: "franceSouthWest", at: 321 },
  { road: "egyptWest", at: 135 },
  { road: "usaPass", at: 288 },
  { road: "usaCoast", at: 246 },
];

// --- Make the countries bigger ------------------------------------------------------
{
  const S = WORLD_SCALE;
  const stretch = (pts) => pts.forEach((p) => {
    p[0] *= S;
    p[1] *= S;
  });
  for (const isl of ISLANDS) {
    isl.cx *= S;
    isl.cz *= S;
    isl.half = Math.round(isl.half * S);
    isl.coast *= S;
    stretch(isl.road);
    for (const t of isl.towns) {
      t.cx *= S;
      t.cz *= S;
      t.hx *= S;
      t.hz *= S;
      t.street.x0 *= S;
      t.street.x1 *= S;
      t.street.z *= S;
      t.island = isl.id;
    }
    // (Still there for code that only needs a country's main town.)
    isl.town = isl.towns[0];
    for (const lm of isl.landmarks) {
      lm.x *= S;
      lm.z *= S;
    }
  }
  for (const r of EXTRA_ROADS) stretch(r.points);
  for (const c of CONNECTORS) stretch(c.points);
  SPAWN.x *= S; // (its z is the lane offset from the main street, which stays at 0)
}

// Every town in every country.
export const TOWNS = ISLANDS.flatMap((isl) => isl.towns);

// The towns' back streets: narrower streets (one lane each way) behind the
// main street, in metres, not stretched. `d`: how far from the main street
// each one runs alongside it (+ north of it); `x0`, `x1`: between which points
// it does. At each end it turns towards the main street and joins it, or
// with `from` the back street that far out instead; or with `to0` / `to1` (a
// road's id) it runs straight on to that road. Each town's flat ground and
// its streets reach `north` and `south` metres from the main street.
export const BACK = { hw: 6.5, lanes: 1, laneW: 5.8, bend: 18, pave: 4.6 };
const TOWN_PLANS = {
  Kingsford: { north: 98, south: 178, back: [
    { d: -75, x0: -610, x1: -216 },
    { d: -148, x0: -570, x1: -250, from: -75 },
    { d: 75, x0: -610, to1: "britainNorth" },
  ] },
  Ashby: { north: 178, south: 100, back: [
    { d: 75, x0: 176, x1: 520 },
    { d: 148, x0: 340, x1: 484, from: 75 },
    { d: -72, x0: 200, x1: 420 },
  ] },
  Paris: { north: 104, south: 176, back: [
    { d: 75, x0: 2400, x1: 2890 },
    { d: -75, x0: 2400, x1: 2890 },
    { d: -146, x0: 2738, x1: 2850, from: -75 },
  ] },
  Belleville: { north: 104, south: 176, back: [
    { d: 75, x0: 2766, x1: 3044 },
    { d: -75, x0: 2766, x1: 3044 },
    { d: -146, x0: 2800, x1: 3010, from: -75 },
  ] },
  "Al Nahr": { north: 104, south: 100, back: [
    { d: 75, x0: -244, x1: 244 },
    { d: -72, x0: -244, to1: "egyptPyramids" },
  ] },
  "Al Wadi": { north: 100, south: 174, back: [
    { d: 72, x0: -524, x1: -272 },
    { d: -75, x0: -524, x1: -272 },
    { d: -146, x0: -490, x1: -300, from: -75 },
  ] },
  Downtown: { north: 186, south: 112, back: [
    { d: 80, x0: -2958, x1: -2486 },
    { d: 156, x0: -2910, x1: -2530, from: 80 },
    { d: -82, to0: "usaSouth", to1: "usaEast" },
  ] },
  Springfield: { north: 104, south: 104, back: [
    { d: 75, x0: -2958, x1: -2642 },
    { d: -72, x0: -2958, x1: -2642 },
  ] },
};
export const BACK_STREETS = [];
for (const t of TOWNS) {
  const p = TOWN_PLANS[t.name];
  t.cz = t.street.z + (p.north - p.south) / 2;
  t.hz = (p.north + p.south) / 2;
  t.back = p.back.map((b, k) => {
    const road = { ...b, id: `${t.name.toLowerCase().replace(" ", "-")}-back-${k}`, island: t.island, town: t, z: t.street.z + b.d, z0: t.street.z + (b.from ?? 0) };
    BACK_STREETS.push(road);
    return road;
  });
}

// The tracks through the forests (forestTracks.js): the points each winds
// past, its first and last on the roads it joins.
export const FORESTS = [
  { name: "Badger Wood", island: "britain", knots: [[-513, 347.2], [-515.7, 341.3], [-519.8, 332.8], [-495.1, 290.8], [-520.9, 250.8], [-503, 212], [-535.5, 175.5], [-569, 128], [-612, 129], [-652, 119], [-694.8, 128.2], [-704, 81], [-748, 73], [-787.6, 80.2], [-796.2, 76.3], [-802.1, 73.6]] },
  { name: "Foxglove Forest", island: "britain", knots: [[725.1, -522.6], [730, -526.8], [737.2, -533], [760, -505], [775.5, -486.2], [784.5, -504.5], [821.2, -480.9], [857, -464], [889, -428], [879, -388], [889, -348], [879, -308], [889, -268], [879.1, -229.2], [872.9, -189.2], [854.2, -168.5], [815, -160], [766.4, -172.8], [757, -172], [750.5, -171.5]] },
  { name: "Owl Wood", island: "britain", knots: [[-121.2, 715.6], [-121.8, 722.1], [-122.6, 731.6], [-102.2, 776.5], [-57.8, 775.5], [-23, 808], [17.8, 791.5], [62.2, 792.5], [97.8, 759.5], [136.5, 742.2], [161, 696], [206.2, 688.5], [240, 657], [264.2, 630.8], [289.5, 578.4], [281.7, 572.9], [276.4, 569.1]] },
  { name: "Forêt des Cerfs", island: "france", knots: [[2943.2, 676.5], [2941.9, 670.1], [2940.1, 660.8], [2925.5, 620.5], [2879.8, 604.5], [2839.8, 587.5], [2803.2, 612.9], [2760.8, 611.1], [2718, 619], [2693.5, 572.5], [2646.5, 539.5], [2638.5, 493.8], [2621.5, 453.8], [2653.6, 400.6], [2660.7, 394.3], [2665.6, 390]] },
  { name: "Bois du Renard", island: "france", knots: [[2294, 82.5], [2293.6, 76], [2292.9, 66.5], [2294.9, 25.2], [2293, -16], [2303, -56], [2293, -96], [2322, -115], [2359, -132], [2400.8, -131.1], [2440.8, -148.9], [2482, -147], [2523.2, -148.9], [2551, -160], [2551.3, -210.5], [2552.9, -219.8], [2554, -226.2]] },
  { name: "Bear Hollow", island: "usa", knots: [[-2697.1, -40.8], [-2691.8, -37.1], [-2684, -31.6], [-2648.8, -43.1], [-2608.8, -44.9], [-2567.2, -35.8], [-2540.2, -60.5], [-2493.5, -85.8], [-2510.9, -126.8], [-2501, -168], [-2502.5, -210.2], [-2477.1, -246.8], [-2470.3, -293.6], [-2476.4, -300.9], [-2480.6, -305.9]] },
  { name: "Pine Creek Forest", island: "usa", knots: [[-2190.1, 362.4], [-2184.8, 366.1], [-2177, 371.5], [-2150.9, 409.2], [-2134, 445], [-2110.9, 489.2], [-2101, 528], [-2131.2, 547.1], [-2170, 565], [-2210, 555], [-2247.8, 572.5], [-2277, 568], [-2270.7, 534.4], [-2275.7, 517.4], [-2284.4, 513.6], [-2290.3, 510.9]] },
  { name: "Eagle Ridge Woods", island: "usa", knots: [[-3062.1, -112], [-3059.9, -118.1], [-3056.6, -127], [-3020.2, -115.5], [-2976.8, -116.9], [-2935.8, -99.5], [-2895.8, -108.5], [-2856.8, -107.1], [-2818, -117], [-2776.8, -123.1], [-2741.5, -155.5], [-2695, -172], [-2661, -220], [-2612.3, -215.3], [-2603.7, -211.3], [-2597.8, -208.6]] },
];

// The thin country lanes (lanes.js), the same way.
export const LANES = [
  { name: "Hedgehog Lane", island: "britain", knots: [[-404.6, -224.6], [-411.1, -225], [-420.6, -225.6], [-445.2, -208.9], [-484, -199], [-524, -209], [-564, -199], [-604, -209], [-645.2, -199.1], [-681.8, -240.5], [-724, -239], [-762.8, -227.1], [-771.3, -231.3], [-777.1, -234.2]] },
  { name: "Primrose Lane", island: "britain", knots: [[715.5, -533.3], [720.3, -537.7], [727.2, -544.2], [752.9, -565.2], [727.1, -602.8], [729, -644], [735.1, -685.2], [737, -724], [721.2, -743.8], [684, -753], [642.8, -743.1], [607, -776], [567.5, -752.5], [535.1, -717.2], [529.1, -684.4], [523.9, -676.4], [520.4, -670.9]] },
  { name: "Blackberry Lane", island: "britain", knots: [[410.2, 9.6], [406.7, 15.1], [401.5, 23.1], [368.5, 24.5], [340, 49], [297.8, 47.5], [262.2, 72.5], [223.5, 97.8], [224.2, 142.8], [200.1, 164.1], [193.6, 171], [189.1, 175.8]] },
  { name: "Duck Pond Lane", island: "britain", knots: [[-727.6, 343.5], [-730.7, 349.3], [-735.2, 357.6], [-753, 396], [-721, 424], [-682.8, 448.9], [-644, 431], [-601.8, 424.5], [-561.8, 415.5], [-524, 433], [-496, 401], [-448.5, 367.5], [-413.5, 316.4], [-419.8, 309.3], [-424.2, 304.4]] },
  { name: "Chemin du Moulin", island: "france", knots: [[3378.3, 392.4], [3383.9, 395.6], [3392.2, 400.3], [3422, 379], [3438.5, 332.5], [3471, 296], [3446, 259], [3447, 216], [3437.1, 177.2], [3439, 136], [3421.1, 97.2], [3406, 53], [3381.1, 17.2], [3382.9, -25.2], [3373.1, -62.8], [3366.9, -105.2], [3351.9, -135.8], [3342.5, -136.5], [3336, -136.9]] },
  { name: "Chemin des Pommiers", island: "france", knots: [[2070.7, -399.1], [2077.1, -398.3], [2086.6, -397.1], [2124.2, -411.5], [2159.8, -436.5], [2204.2, -435.5], [2222, -483], [2268.2, -515.5], [2306, -525], [2343.8, -507.5], [2396.1, -481], [2402.9, -487.7], [2407.6, -492.2]] },
  { name: "Chemin des Coquelicots", island: "france", knots: [[3115.2, -452.9], [3118, -458.7], [3122.2, -467.2], [3092.2, -492.5], [3047.8, -507.5], [3012.2, -532.5], [2968.8, -531.1], [2930, -541], [2890, -539], [2852.2, -548.5], [2808.8, -571.1], [2767, -572], [2731.2, -531.1], [2691.2, -540.9], [2650, -539], [2605.8, -538.8], [2617.2, -498.3], [2620.5, -489.4], [2622.7, -483.3]] },
  { name: "Palm Tree Lane", island: "egypt", knots: [[296, -3203.2], [299.3, -3208.8], [304, -3217], [345.2, -3229.1], [382.8, -3246.9], [424, -3237], [461.8, -3254.5], [493.2, -3229.8], [525, -3210], [542.8, -3173.1], [572.9, -3155.2], [571.1, -3112.8], [596.9, -3075.2], [587.5, -3031.8], [628.9, -2995.2], [619, -2954], [629, -2914], [607.9, -2860.4], [599, -2857], [592.9, -2854.7]] },
  { name: "Camel Lane", island: "egypt", knots: [[354.1, -2458.3], [355, -2451.8], [356.2, -2442.4], [336, -2429], [306.2, -2421.5], [262.8, -2398.9], [224, -2389], [184, -2399], [144, -2389], [104, -2399], [61.8, -2389.5], [23.8, -2436], [22.9, -2445.5], [22.2, -2451.9]] },
  { name: "Old Well Lane", island: "egypt", knots: [[447.4, -2183], [451, -2177.6], [456.4, -2169.8], [497.2, -2181.1], [534.8, -2190.9], [579, -2214], [612.5, -2253.5], [644.9, -2291.2], [627, -2330], [645, -2370], [635, -2410], [631.5, -2434], [622.4, -2436.7], [616.1, -2438.6]] },
  { name: "Old Mill Lane", island: "usa", knots: [[-3239.5, 320.8], [-3244.6, 324.8], [-3252.1, 330.7], [-3282, 323], [-3304.8, 340.9], [-3335, 352], [-3354, 381], [-3397.5, 380.5], [-3414.5, 427.5], [-3446.9, 462.8], [-3437, 504], [-3446.5, 546.2], [-3398.5, 580.5], [-3363.2, 620.9], [-3320.8, 619.1], [-3284.2, 636.5], [-3239, 644], [-3200.8, 676.9], [-3164.2, 643.5], [-3112.6, 629.8], [-3105.5, 623.5], [-3100.6, 619.1]] },
];
