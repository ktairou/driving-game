// (First, so it hears about anything that goes wrong from the start.)
import { report } from "./report.js";
import "./lightLimit.js";
import { LITE, START_LEVEL, TOUCH } from "./pictureSize.js";
import { releasePictures, releaseShapes, reloadIfLost, liveSurface, drawingGone, drawingLost, restarts, startedWell, startFailed, lastStartFailed, forgetFailures } from "./memory.js";
import { Engine, Scene, Color4, DefaultRenderingPipeline, ImageProcessingConfiguration, ColorCurves, KhronosTextureContainer2 } from "@babylonjs/core";
import { PRESETS, LEVELS, loadSettings, saveSettings } from "./quality.js";
import { setupSky, createShadows } from "./sky.js";
import { LOOK } from "./look.js";
import { World } from "./world/world.js";
import { Colliders } from "./world/colliders.js";
import { driveLog } from "./drives.js";
import { DriveReplay } from "./replay.js";
import { setReplay } from "./world/homeScreens.js";
import { buildTerrain, weatherFx } from "./world/terrain.js";
import { buildRoad } from "./world/road.js";
import { planRoadworks } from "./world/roadworks.js";
import { buildMotorwayKit, planMotorwayKit, servicesApproach } from "./world/motorwayKit.js";
import { Roadworks } from "./world/cones.js";
import { buildTown } from "./world/town.js";
import { buildLandmarks } from "./world/landmarks.js";
import { planWonders, buildWonders } from "./world/wonders.js";
import { buildNature } from "./world/nature.js";
import { buildUndergrowth } from "./world/undergrowth.js";
import { buildFields, planFields } from "./world/fields.js";
import { FarmLife } from "./world/farmLife.js";
import { buildXmas, planParkXmas } from "./world/xmas.js";
import { buildCandyCanes } from "./world/candyCanes.js";
import { buildRoundabouts } from "./world/roundabouts.js";
import { planCarParks, buildCarParks } from "./world/carParks.js";
import { planAirports, buildAirports } from "./world/airports.js";
import { planVolcanoes, Volcanoes } from "./world/volcanoes.js";
import { Planes } from "./world/planes.js";
import { Flights, VIEWS } from "./flight.js";
import { planRunningTracks, buildRunningTracks } from "./world/runningTracks.js";
import { planSpeedSigns, SpeedSigns } from "./world/speedSigns.js";
import { planRoadSigns, RoadSigns } from "./world/roadSigns.js";
import { Plates } from "./plates.js";
import { ChristmasElf, elfPortrait } from "./world/elf.js";
import { buildShops } from "./world/shops.js";
import { buildBigShops, planBigShops, planMoreBigShops } from "./world/bigShops.js";
import { buildZoos, planZoos } from "./world/zoos.js";
import { ZooLife } from "./world/zooLife.js";
import { buildEventGrounds, planEvents } from "./world/eventGrounds.js";
import { Events } from "./world/eventLife.js";
import { buildGroundCover } from "./world/groundCover.js";
import { updateWind } from "./world/wind.js";
import { buildParks } from "./world/parks.js";
import { buildFlags, flagPicture } from "./world/flags.js";
import { SPAWN, ROAD_SAMPLE_STEP } from "./world/layout.js";
import { halfWidthAt, laneOffset } from "./world/motorway.js";
import { loadCar, loadCarLod, loadVehicle, loadVehicleLod } from "./car/carModel.js";
import { Vehicle } from "./car/vehicle.js";
import { CarDamage } from "./car/damage.js";
import { Cabin } from "./car/cabin.js";
import { Indicators } from "./indicators.js";
import { RouteArrows } from "./routeArrows.js";
import { ParkingAid } from "./parking.js";
import { CarFx, fxKind } from "./car/carFx.js";
import { TyreFx } from "./car/tyres.js";
import { TrafficLights, speedLimitAt } from "./world/trafficLights.js";
import { planStations, buildStations, stationApproach } from "./world/stations.js";
import { planHome, buildHome, atHome } from "./world/home.js";
import { LandmarkModels } from "./world/landmarkModels.js";
import { LondonEye } from "./world/londonEye.js";
import { Fuel, Refuel, pumpSpotAt, NEARLY_EMPTY } from "./fuel.js";
import { ChaseCamera, EdgeBlur } from "./camera.js";
import { Input } from "./input.js";
import { Weather, WEATHERS } from "./weather.js";
import { buildForests, planForests } from "./world/forestTracks.js";
import { buildLanes, planLaneSides } from "./world/lanes.js";
import { SEASONS, Seasons, dressForSeasons } from "./world/seasons.js";
import { Rainbow } from "./world/rainbow.js";
import { GameAudio } from "./audio.js";
import { Traffic, TRAFFIC_MIX } from "./traffic.js";
import { TrafficRotation } from "./trafficRotation.js";
import { People } from "./people.js";
import { Navigator, AutoDriver } from "./navigation.js";
import { renderMapImage, MiniMap, BigMap, PLACES, setBigShops, setEvents, setFuelStations, setZoos } from "./map.js";
import { GARAGE, GOLD, REAL, applyPaint, figures } from "./garage.js";
import { DayNight, TIME_PRESETS } from "./daynight.js";
import { NightLights } from "./nightlights.js";
import { planDragStrips, buildDragStrips } from "./world/dragstrips.js";
import { DragRace } from "./race.js";
import { setDragStrips, setSpeedTraps, setStreetRaces } from "./map.js";
import { planStreetRaces, buildStreetRaces } from "./world/streetRaces.js";
import { StreetRace } from "./streetRace.js";
import { HideSeek } from "./hideSeek.js";
import { Lessons } from "./lessons.js";
import { DriveScore } from "./driveScore.js";
import { NavGuide } from "./navGuide.js";
import { NavPanel } from "./navPanel.js";
import { NavView } from "./navView.js";
import { speak, hush, loadVoice, misses as voiceMisses, voiceState } from "./voice.js";
import { planSpeedTraps, planTownCameras, buildSpeedTraps, cameraEye } from "./world/speedtraps.js";
import { SpeedTraps } from "./traps.js";
import { PhotoMode } from "./photo.js";
import { Rescue } from "./rescue.js";
import { VolcanoRescue } from "./volcanoRescue.js";
import { SpeedPhotos } from "./speedPhotos.js";
import { PhotoAlbum } from "./album.js";
import { FinishShow } from "./finishShow.js";
import { Beacons } from "./beacons.js";
import { PictureCheck } from "./pictureCheck.js";

const $ = (id) => document.getElementById(id);

// Most pictures are KTX2 files (made by tools/compress-textures.mjs), which stay
// compressed in graphics memory. The code that unpacks them ships with the game
// instead of coming from Babylon's website, so the game also works offline.
// (Every entry must be set: a missing one falls back to the website.)
const KTX2 = "assets/ktx2/";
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

const settings = loadSettings();
let level = START_LEVEL;
let preset = { ...PRESETS[level] };
// (Smoothing edges four times over costs an iPad's big screen a lot of memory.)
if (TOUCH) preset.msaa = Math.min(preset.msaa, 2);
// The lightest of all, for when even Low didn't start (memory.js).
if (LITE) Object.assign(preset, { scale: 0.85, trees: 600, rocks: 120, traffic: 12, parked: 8, motorway: 14, realKinds: 2, people: 14 });

// ---------- Stop the iPad from zooming, scrolling or bouncing ----------
document.addEventListener("gesturestart", (e) => e.preventDefault());
document.addEventListener("dblclick", (e) => e.preventDefault());
document.addEventListener(
  "touchmove",
  (e) => {
    if (!e.target.closest(".panel-card, .map-side")) e.preventDefault();
  },
  { passive: false },
);

function setProgress(fraction, text) {
  $("bar-fill").style.width = `${Math.round(fraction * 100)}%`;
  // (Not over the words that say the drawing has been taken away: memory.js.)
  if (text && !drawingGone()) $("loading-text").textContent = text;
}
// Short pause so the loading bar can repaint between heavy steps.
const nextFrame = () => new Promise((r) => setTimeout(r, 30));

let toastTimer = 0;
function toast(text) {
  const el = $("toast");
  el.textContent = text;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2800);
}

const IDLE = { steer: 0, throttle: 0, brake: 0, handbrake: true, steerAnalog: false };

async function start() {
  // (Not until the iPad has really given the game something to draw on: memory.js.)
  const { canvas, engine } = await liveSurface(
    $("game"),
    // (Asked two ways in turn, try after try: an iPad that has just taken the
    // drawing away has gone on refusing the first, over and over. As usual,
    // and without asking for the fast chip. The older WebGL 1 is no use: the
    // cars' pictures don't load in it.)
    (c, n = 0) =>
      new Engine(c, false, {
        stencil: true,
        antialias: false,
        ...(n % 2 === 0 ? { powerPreference: "high-performance" } : {}),
        adaptToDeviceRatio: false,
        preserveDrawingBuffer: false,
        doNotHandleContextLost: true, // (the game starts again instead: memory.js)
      }),
  );
  report.watchCanvas(canvas);
  reloadIfLost(canvas);
  report.add("info", `Opened (${performance.getEntriesByType?.("navigation")[0]?.type ?? "?"}) · started again ${restarts()} times lately`);
  const applyScale = () => {
    const s = Math.min(preset.scale, window.devicePixelRatio || 1);
    engine.setHardwareScalingLevel(1 / s);
  };
  applyScale();
  window.addEventListener("resize", () => engine.resize());

  const scene = new Scene(engine);
  scene.clearColor = new Color4(0.62, 0.7, 0.8, 1);
  scene.skipPointerMovePicking = true;

  setProgress(0.04, "Painting the sky…");
  const sky = await setupSky(scene);

  setProgress(0.12, "Shaping four countries…");
  await nextFrame();
  const world = new World();
  // Road works on the motorways (before traffic and the speed limits use them).
  planRoadworks(world);
  // The tracks through the forests, and the airports, are kept clear of everything planned after them.
  planForests(world);
  const airports = planAirports(world);
  const volcanoList = planVolcanoes(world);
  planWonders(world);
  const colliders = new Colliders();
  // Fuel stations are planned before the ground is built, so it can be levelled under them.
  // (The motorways' services have one each too.)
  const services = planMotorwayKit(world);
  const stations = planStations(world, services.map((s) => s.fuel));
  // ...and so is your house's plot.
  const home = planHome(world);
  // ...and so are the drag strips (levelled, and kept free of trees).
  const strips = planDragStrips(world);
  // ...and the speed traps (no trees on their poles).
  const traps = planSpeedTraps(world);
  // ...and the towns' speed cameras (on the pavements).
  const townCameras = planTownCameras(world);
  // ...and the street race start gates (no trees on their posts).
  const streetRaces = planStreetRaces(world);
  // ...and a car park by each town (after all the others, so it keeps clear of them).
  const carParks = planCarParks(world);
  // ...and a running track in each country.
  const runningTracks = planRunningTracks(world);
  // ...and the big shops out on Britain's roads.
  const bigShops = planBigShops(world);
  // ...and a zoo in each country.
  const zoos = planZoos(world);
  // ...and the rest of the big shops, in every country.
  bigShops.push(...planMoreBigShops(world, bigShops));
  // ...and a funfair and a car show in each (last, so nothing else has to move for them).
  const eventGrounds = planEvents(world);
  setProgress(0.22, "Laying the land and sea…");
  await nextFrame();
  buildTerrain(scene, world);
  setProgress(0.3, "Building roads and bridges…");
  await nextFrame();
  const road = buildRoad(scene, world, colliders);
  buildRoundabouts(scene, world, colliders);
  const roadworks = new Roadworks(scene, world, colliders);
  setProgress(0.36, "Building the towns…");
  const town = await buildTown(scene, world, colliders);
  const landmarks = buildLandmarks(scene, world, colliders);
  landmarks.casters.push(...buildWonders(scene, world, colliders).casters);
  const stationParts = buildStations(scene, world, colliders, stations);
  const carParkParts = buildCarParks(scene, world, colliders, carParks);
  const motorwayKit = buildMotorwayKit(scene, world, colliders, services, carParkParts.mats, settings.units);
  const bigShopParts = buildBigShops(scene, world, colliders, bigShops, carParkParts.mats);
  const zooParts = buildZoos(scene, world, colliders, zoos, carParkParts.mats);
  const eventParts = buildEventGrounds(scene, world, colliders, eventGrounds, carParkParts.mats.yard);
  const trackParts = buildRunningTracks(scene, world, colliders, runningTracks);
  const planes = new Planes(scene);
  const airportParts = buildAirports(scene, world, colliders, planes);
  road.nearCasters.push(...airportParts.nearCasters, ...(roadworks.nearCasters ?? []), ...motorwayKit.nearCasters);
  const flights = new Flights(scene, world, airports, planes);
  // (The road signs are placed first: the speed limits and the trees keep clear.)
  const roadSigns = new RoadSigns(scene, world, colliders, planRoadSigns(world, [
    ...world.forests.flatMap((t) => [t.line[0], t.line[t.line.length - 1]].map((p) => ({ name: t.name, kind: "tree", x: p.x, z: p.z }))),
    ...carParks.map((p) => ({ name: "Car park", kind: "parking", x: p.ox, z: p.oz })),
    ...bigShops.map((s) => ({ name: s.name, kind: "trolley", x: s.ox, z: s.oz })),
    ...zoos.map((z) => ({ name: z.name, kind: "paw", x: z.ox, z: z.oz })),
    ...eventGrounds.map((g) => ({ name: g.kind === "fair" ? "Funfair" : "Car show", kind: "fair", x: g.ox, z: g.oz })),
    ...runningTracks.map((t) => ({ name: "Running track", kind: "track", x: t.ox, z: t.oz })),
    ...stations.map((s) => ({ name: "Fuel", kind: "pump", x: s.x, z: s.z })),
  ]));
  const speedSigns = new SpeedSigns(scene, world, colliders, planSpeedSigns(world, roadSigns.signs), settings.units);
  const homeParts = buildHome(scene, world, colliders, home);
  // (The rooms are lit by their own lamp, never the sun.)
  home.parts = homeParts;
  const dragParts = buildDragStrips(scene, world, colliders, strips);
  const trapParts = buildSpeedTraps(scene, world, colliders, traps, townCameras);
  const gateParts = buildStreetRaces(scene, world, colliders, streetRaces);
  const landmarkModels = new LandmarkModels(scene, world, colliders);
  const londonEye = new LondonEye(scene, world, colliders);
  const parks = buildParks(scene, world, colliders, town.parks, preset, town.lampGlow);
  town.lampSpots.push(...stationParts.lampSpots, ...carParkParts.lampSpots, ...bigShopParts.lampSpots, ...zooParts.lampSpots, ...eventParts.lampSpots, ...motorwayKit.lampSpots, ...airportParts.lampSpots, ...trackParts.lampSpots, ...parks.lampSpots, ...dragParts.lampSpots);
  const flags = buildFlags(scene, world, colliders, { roofs: town.roofs, parks: town.parks, stations, strips, roadSigns: roadSigns.signs });
  airportParts.walkSpots.forEach((sp, i) => town.pavementSpots.splice(Math.min(town.pavementSpots.length, i * 5 + 2), 0, sp));
  // (Mixed in near the front, so some people stroll in the parks even when there are few people.)
  parks.walkSpots.forEach((sp, i) => town.pavementSpots.splice(Math.min(town.pavementSpots.length, i * 3), 0, sp));
  setProgress(0.42, "Planting trees…");
  await nextFrame();
  // (The Christmas trees in the parks go in first: the parks' own trees keep out of their way.)
  const parkXmas = planParkXmas(world, colliders, town.parks, parks.trees);
  const farm = planFields(world);
  const forestParts = buildForests(scene, world, colliders, world.forests);
  planLaneSides(world, world.lanes, farm);
  forestParts.casters.push(...buildLanes(scene, world, colliders, world.lanes).casters);
  const nature = buildNature(scene, world, colliders, preset, [...parks.trees, ...town.yardTrees, ...zooParts.trees, ...farm.trees]);
  const fields = buildFields(scene, world, colliders, preset, farm);
  // (They moo and baa when you're near.)
  const farmLife = new FarmLife(scene, world, fields, { moo: (v) => audio.moo(v), baa: (v) => audio.baa(v) });
  // (Its animals come once you're near one.)
  const zooLife = new ZooLife(scene, world, zoos, { caster: (m) => csm.addShadowCaster(m, false), call: (kind, v) => audio.zoo(kind, v) });
  const cover = buildGroundCover(scene, world, colliders, preset, nature.trunk);
  const wild = buildUndergrowth(scene, world, colliders, preset, nature.trees, cover.bushes);
  const xmas = buildXmas(scene, world, colliders, parkXmas);
  const candyCanes = buildCandyCanes(scene, world, colliders);

  setProgress(0.46, "Bringing the car round…");
  // The concept car, or one of the downloaded vehicles.
  // (One at a time: the loaders find a model's parts by their names.)
  let loading = Promise.resolve();
  const loadEntry = (entry, onProgress) => {
    const load = loading.then(() => (entry.model ? loadVehicle(scene, entry.model, onProgress) : loadCar(scene, onProgress)));
    loading = load.catch(() => {});
    return load;
  };
  let carEntry = GARAGE.find((g) => g.id === settings.car) ?? GARAGE[0];
  let car;
  try {
    car = await loadEntry(carEntry, (p) => setProgress(0.46 + p * 0.2));
  } catch (err) {
    console.warn("couldn't load", carEntry.id, err);
    carEntry = GARAGE[0];
    car = await loadCar(scene);
  }
  let paint = carEntry.paint;
  applyPaint(car, paint);
  const vehicle = new Vehicle(car, world, colliders, carEntry.spec);
  const damage = new CarDamage(scene, car);
  // "My drives" on the TVs at home: your car driving them again, in 3D.
  const replay = new DriveReplay(scene, world);
  replay.setCar(car);
  setReplay(replay);
  vehicle.onImpact = (hit) => damage.hit(hit);
  const fuel = new Fuel(settings.fuel);
  fuel.electric = !!carEntry.electric;
  fuel.auto = settings.fuelMode === "auto";
  // You start at home, on the drive, nose to the road.
  vehicle.place(home.park.x, home.park.z, home.park.heading);

  setProgress(0.7, "Filling the roads…");
  releaseShapes(scene);
  releasePictures(scene);
  const lod = await loadCarLod(scene);
  // The real cars are drawn in traffic (and as race rivals) from their light copy.
  const lodFile = (id) => (REAL.some((g) => g.model === id) ? `${id}_lod` : id);
  // The plain kinds ("more" of them only on the High setting: each kind costs
  // graphics memory, and an iPad, Medium on Auto, closes the page if that runs
  // out), and the garage's real cars taking turns, so many at once by setting
  // (trafficRotation.js).
  const rotation = new TrafficRotation(REAL, preset.realKinds ?? 0);
  const mix = [...TRAFFIC_MIX.filter((t) => level === "high" || !t.more), ...rotation.first()];
  let loadedKinds = 0;
  const kinds = await Promise.all(
    mix.map(async (t) => {
      try {
        const v = await loadVehicleLod(scene, t.id, lodFile(t.id));
        setProgress(0.7 + (++loadedKinds / mix.length) * 0.15, "Filling the roads…");
        return { ...t, ...v };
      } catch (err) {
        console.warn("couldn't load traffic", t.id, err);
        return null;
      }
    }),
  );
  const lights = new TrafficLights(scene, world, colliders);
  const traffic = new Traffic(scene, world, [{ id: "gt", mesh: lod, length: 4.6, halfWidth: 1.0, weight: 1, parked: true, coloured: true, tailLamps: lod.metadata?.tailLamps, wheels: lod.metadata?.wheels }, ...kinds.filter(Boolean)], preset);
  // What each kind of traffic sounds like (audio.js): a real car's own
  // engine, else a plain one (the city bus is electric).
  const soundOfKind = new Map(REAL.map((g) => [g.model, g.sound]));
  const soundOfCar = (car) => soundOfKind.get(car.type.id) ?? (car.type.id === "gt" ? "sports" : car.type.id === "citybus" ? "electric" : "everyday");
  const listener = { x: 0, z: 0, rx: 1, rz: 0 };
  // Their number plates (the nearest cars').
  const plates = new Plates(scene, world, traffic);
  // Cars in the car parks' bays: about half full (fewer on a slower setting).
  {
    const share = 0.55 * Math.min(1, Math.max(0.5, preset.parked / 38));
    for (const p of [...carParks, ...bigShops, ...zoos, ...services]) for (const b of p.bays) if (b.pick < share) traffic.addParked(b.x, b.z, b.yaw, traffic._colour(), traffic._pickType(true).id).kerb = true;
  }
  traffic.lights = lights;
  // Brake lights and a soft shadow under every vehicle (yours is the extra one).
  const carFx = new CarFx(scene, traffic.maxInstances + 1);
  traffic.fx = carFx;
  // (The concept car's own lamps light up, so it needs no added glow.)
  const playerKind = (c) => {
    const g = c.geometry;
    return fxKind({ lamps: c.tailLamps ?? [], length: g.length ?? 4.6, halfWidth: g.halfWidth ?? 1, centreZ: g.front !== undefined ? (g.front + g.rear) / 2 : 0 });
  };
  let playerFx = playerKind(car);
  const tyres = new TyreFx(scene, world, preset.smoke);
  const people = new People(scene, world, town.pavementSpots, preset, false);
  // The shops you can walk into, with a shopkeeper and customers inside.
  const shops = buildShops(scene, [...town.shops, ...bigShopParts.doors]);
  shops.setCrowd(people.addShops(shops.slots, town.shops));

  const chase = new ChaseCamera(scene, world, car, settings.cameraMode);
  chase.camera.maxZ = preset.viewDistance;
  scene.activeCamera = chase.camera;
  chase.update(0, vehicle);

  sky.light.excludedMeshes.push(...homeParts.inside.meshes, ...shops.meshes);
  const csm = createShadows(scene, sky.light, chase.camera, preset);
  for (const m of [...car.shadowMeshes, ...town.casters, ...nature.casters, ...forestParts.casters, ...fields.casters, ...farmLife.casters, ...zooParts.casters, ...cover.casters, ...road.casters, ...landmarks.casters, ...londonEye.casters, ...traffic.types.map((t) => t.mesh), ...lights.casters, ...stationParts.casters, ...carParkParts.casters, ...bigShopParts.casters, ...trackParts.casters, ...planes.casters, ...homeParts.casters, ...parks.casters, ...flags.casters, ...dragParts.casters, ...trapParts.casters, ...gateParts.casters]) csm.addShadowCaster(m, false);
  // Only what's near you is put through the shadow pass. Left to itself it
  // works through every caster on the whole map, for every cascade, every
  // frame: about a third of the frame's time on an iPad's setting. The near
  // ones are picked again twice a second (and when the list changes); things
  // that move (your car, the traffic, people) always count as near.
  {
    const map = csm.getShadowMap();
    const near = [];
    let stamp = -1;
    let listed = -1;
    map.getCustomRenderList = (layer, list) => {
      const now = performance.now();
      if (layer === 0 && (now - stamp > 500 || list.length !== listed)) {
        stamp = now;
        listed = list.length;
        near.length = 0;
        const eye = chase.camera.globalPosition;
        const reach = csm.shadowMaxZ + 80; // (tall things throw shadows in from further off)
        for (const m of list) {
          if (m.skeleton || m.alwaysSelectAsActiveMesh || (m.parent && m.parent.name !== "__root__")) {
            near.push(m);
            continue;
          }
          const bs = m.getBoundingInfo().boundingSphere;
          const c = bs.centerWorld;
          if (Math.hypot(c.x - eye.x, c.y - eye.y, c.z - eye.z) - bs.radiusWorld < reach) near.push(m);
        }
      }
      return near;
    };
  }
  // Real landmark models load as you get near them.
  landmarkModels.onLoaded = (meshes) => meshes.forEach((m) => csm.addShadowCaster(m, false));
  landmarkModels.update(home.park.x, home.park.z);
  // Tower Bridge is nearly a kilometre long, and the shadow maps draw every
  // caster however far off it is, so each stretch of it casts only while
  // you're near enough for its shadow to show (checked once a second).
  const castNear = (x, z) => {
    for (const part of road.nearCasters) {
      const [x0, z0, x1, z1] = part.box;
      const near = Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1)) < preset.shadowMaxZ + 100;
      if (near === !!part.casting) continue;
      part.casting = near;
      for (const m of part.meshes) near ? csm.addShadowCaster(m, false) : csm.removeShadowCaster(m, false);
    }
  };
  castNear(home.park.x, home.park.z);


  // ---------- Camera effects ----------
  const pipeline = new DefaultRenderingPipeline("post", true, scene, [chase.camera]);
  const ip = pipeline.imageProcessing;
  ip.toneMappingEnabled = true;
  ip.toneMappingType = LOOK.toneMapping === "neutral" ? ImageProcessingConfiguration.TONEMAPPING_KHR_PBR_NEUTRAL : ImageProcessingConfiguration.TONEMAPPING_ACES;
  ip.exposure = LOOK.exposure;
  ip.contrast = LOOK.contrast;
  ip.vignetteEnabled = LOOK.vignette;
  ip.vignetteWeight = 1.6;
  ip.vignetteStretch = 0.4;
  ip.colorCurvesEnabled = true;
  const curves = new ColorCurves();
  curves.globalSaturation = LOOK.saturation;
  ip.colorCurves = curves;
  pipeline.bloomThreshold = 0.92;
  pipeline.bloomWeight = 0.22;
  pipeline.bloomKernel = 48;
  pipeline.bloomScale = 0.5;
  pipeline.sharpen.edgeAmount = 0.18;
  const applyEffects = () => {
    pipeline.samples = preset.msaa;
    pipeline.fxaaEnabled = preset.fxaa;
    pipeline.bloomEnabled = preset.bloom;
    pipeline.sharpenEnabled = preset.sharpen;
    csm.numCascades = preset.cascades;
    csm.shadowMaxZ = preset.shadowMaxZ;
  };
  applyEffects();
  // At speed the screen's edges blur a little (High only). Made after the
  // effects above, so it comes last, after the colour grading.
  let edgeBlur = preset.edgeBlur ? new EdgeBlur(chase.camera) : null;

  // ---------- Weather and sound ----------
  const findMats = (re) => scene.materials.filter((m) => re.test(m.name));
  const asphalt = findMats(/^(asphalt|asphaltTop|paintWhite|paintYellow|pavers)$/);
  for (const m of asphalt) m._baseTint = m.albedoColor.clone();
  const weather = new Weather(scene, sky, world, preset, { asphalt, leaves: findMats(/^(leaves|groundCover|palmFronds)/) });
  weather.set(settings.weather);
  dressForSeasons(scene);
  const seasons = new Seasons(scene, world, nature.broad, preset);
  const setSeason = (id, now) => {
    seasons.set(id, now);
    weather.season = seasons.id;
  };
  setSeason(settings.season, true);
  const rainbow = new Rainbow(scene);
  const daynight = new DayNight(scene, sky, pipeline, weather, settings.hour);
  let schoolHour = null; // (your own time of day, while a driving lesson has another)
  const nightLights = new NightLights(scene, { world, town, car, lod });
  for (const t of traffic.types) if (t.lights) nightLights.addTrafficLights(t.lights);

  // Swap the vehicle you're driving for another one, where you are now.
  const swapCar = async (entry, paintOverride = null) => {
    const next = await loadEntry(entry);
    const old = car;
    car = next;
    carEntry = entry;
    paint = paintOverride ?? entry.paint;
    applyPaint(car, paint);
    vehicle.setCar(car, entry.spec);
    vehicle.sync();
    playerFx = playerKind(car);
    damage.setCar(car);
    replay.setCar(car);
    nightLights.setCar(car);
    indicators.setCar(car);
    audio.setEngine(entry.sound);
    // (Before the old vehicle goes: the cockpit kit hangs off its body.)
    cabin.setCar(car, entry);
    parking.setCar(car, entry);
    elf?.setCar(car);
    chase.car = car;
    chase._first = true;
    for (const m of old.shadowMeshes) csm.removeShadowCaster(m, false);
    for (const m of car.shadowMeshes) csm.addShadowCaster(m, false);
    old.root.dispose(false, true);
    fuel.electric = !!entry.electric;
  };
  // A kind of vehicle the traffic can draw (loading it if it isn't on the roads
  // yet): its id, or "gt" if it couldn't be loaded. (Two asking for the same
  // one at once, a race and the traffic's turns say, share the one load.)
  const kindLoads = new Map();
  const trafficKind = (id) => {
    if (traffic.type(id)) return Promise.resolve(id);
    if (!kindLoads.has(id)) {
      kindLoads.set(
        id,
        (async () => {
          try {
            const v = await loadVehicleLod(scene, id, lodFile(id));
            traffic.addType({ id, ...v });
            nightLights.addTrafficLights(v.lights);
            csm.addShadowCaster(v.mesh, false);
            return id;
          } catch {
            return "gt";
          } finally {
            kindLoads.delete(id);
          }
        })(),
      );
    }
    return kindLoads.get(id);
  };
  let swapping = false;
  let elf = null;
  const audio = new GameAudio();
  const indicators = new Indicators(scene, audio, { left: $("btn-ind-left"), right: $("btn-ind-right") });
  indicators.setCar(car);
  const routeArrows = new RouteArrows(scene, world);
  audio.enabled = settings.sound;
  audio.setEngine(carEntry.sound);
  document.addEventListener("pointerdown", () => audio.start(), true);
  document.addEventListener("keydown", () => audio.start(), true);

  // ---------- The finish of a race ----------
  // Slow motion over the line, your place, a photo finish, the top three
  // lined up under fireworks, then the result card (both kinds of race).
  const finishShow = new FinishShow({
    scene,
    world,
    vehicle,
    traffic,
    audio,
    hooks: {
      camera: () => chase.camera,
      handBack: () => (chase._first = true),
      car: () => car,
      photo: (job) => photos.finish(job),
      warm: (job) => photos.warm(job),
      view: (rec) => album.view(rec),
      night: () => daynight.night,
    },
  });

  // A kind of vehicle off the roads (none of it may be left on them).
  const dropKind = (t) => {
    traffic.types = traffic.types.filter((k) => k !== t);
    nightLights.lodHead = nightLights.lodHead.filter((m) => !t.lights?.includes(m));
    csm.removeShadowCaster(t.mesh, false);
    // (Not the material its extra details share with the other kinds: carModel.js.)
    const all = t.mesh.material;
    if (all?.subMaterials) all.subMaterials = all.subMaterials.filter((m) => m?.name !== "trims");
    t.mesh.dispose(false, true);
  };
  // The garage's real cars take turns in the traffic (not while a race or the
  // road service is on: they hold kinds of their own, and may borrow these).
  rotation.start(traffic, {
    load: trafficKind,
    drop: (id) => {
      const t = traffic.type(id);
      if (t && !traffic.cars.some((c) => c.type === t)) dropKind(t);
    },
    busy: () => lessons.active || race.state !== "idle" || street.state !== "idle" || hideSeek.active || rescue.state !== "idle" || volcanoRescue.active,
  });

  // ---------- Drag races ----------
  // A kind of vehicle loaded only for a race goes again afterwards (it costs
  // graphics memory), unless it is one of the plain kinds on the roads from
  // the start, a real car taking its turn there, or one is parked somewhere.
  const roadKinds = new Set(traffic.types.map((t) => t.id).filter((id) => !rotation.owns(id)));
  const releaseKinds = (ids) => {
    for (const id of ids) {
      const t = traffic.type(id);
      if (!t || roadKinds.has(id) || rotation.owns(id) || traffic.cars.some((c) => c.type === t)) continue;
      dropKind(t);
    }
  };
  const race = new DragRace({
    vehicle,
    traffic,
    audio,
    fuel,
    settings,
    save: saveSettings,
    boardTexture: dragParts.boardTexture,
    hooks: {
      entry: () => carEntry,
      place: (x, z, heading) => {
        vehicle.place(x, z, heading);
        chase._first = true;
      },
      toast,
      ready: () => mode === "drive" && !autodriver.active && !street.active && !lessons.active,
      onStart: () => {
        autodriver.stop();
        $("auto-chip").hidden = true;
        finishShow.warmUp(race);
      },
      kinds: { load: trafficKind, release: releaseKinds },
      show: finishShow,
    },
  });

  // ---------- Map and self-driving ----------
  const navigator = new Navigator(world);
  const autodriver = new AutoDriver(world, navigator);
  autodriver.lights = lights;
  autodriver.colliders = colliders;
  const mapImage = renderMapImage(world, town.parks, !LITE);
  report.checkCanvas("The map picture", mapImage);
  report.provide(() => ({ engine, scene, level, settings, preset, pipeline, daynight, mapImage, car, damage, chase, mode }));
  const minimap = new MiniMap($("minimap"), mapImage);
  // The sat nav: what's next, its map, and its panel in the corner.
  const navGuide = new NavGuide({ settings, daynight });
  const navView = new NavView(world, mapImage.land, town.roofs);
  const navPanel = new NavPanel({ view: navView, settings, onTap: () => $("minimap").click() });
  // The cockpit seen from the driver's seat (dials, wheel, map screen...).
  const cabin = new Cabin(scene, { vehicle, fuel, damage, daynight, settings, minimap, navGuide, navView });
  cabin.indicators = indicators; // (for the arrows on its dials)
  cabin.setCar(car, carEntry);
  // Reversing: the rear camera and the parking sensors.
  const parking = new ParkingAid(scene, { engine, vehicle, colliders, audio, camera: chase.camera, settings });
  parking.setCar(car, carEntry);
  cabin.setRear(parking); // (its picture is on the car's own screen too)

  // ---------- Speed traps ----------
  // (Only when you're driving yourself: not self-driving, not on foot.)
  const speedTraps = new SpeedTraps({
    traps,
    cameras: townCameras,
    vehicle,
    settings,
    save: saveSettings,
    hooks: {
      active: () => mode === "drive" && !autodriver.active,
      entry: () => carEntry,
      flash: (k) => trapParts.flash(k),
      // Over the limit: the camera takes your picture (country added, as trap names repeat).
      photo: (t, speed, limit, end) => photos.snap({ from: cameraEye(t, end), speed, limit, place: `${t.town ?? t.name}, ${world.islandById(t.island).def.name}` }),
    },
  });
  let guide = null; // { route, name, progress, x, z, race (a street race's route) }
  let picked = null; // destination chosen on the big map

  // ---------- Street races ----------
  const street = new StreetRace({
    world,
    navigator,
    vehicle,
    traffic,
    audio,
    fuel,
    settings,
    save: saveSettings,
    parts: gateParts,
    hooks: {
      entry: () => carEntry,
      place: (x, z, heading) => {
        vehicle.place(x, z, heading);
        chase._first = true;
      },
      toast,
      ready: () => mode === "drive" && !autodriver.active && !race.active && !lessons.active && !hideSeek.active,
      onStart: () => {
        autodriver.stop();
        $("auto-chip").hidden = true;
        finishShow.warmUp(street);
      },
      // The race's route shows on the little map, like a route you picked.
      guide: (route, name) => {
        if (route) {
          const end = route.points[route.points.length - 1];
          guide = { route, name, progress: 0, x: end.x, z: end.z, race: true };
        } else if (guide?.race) guide = null;
      },
      kinds: { load: trafficKind, release: releaseKinds },
      show: finishShow,
    },
  });
  // ---------- Hide and seek ----------
  // Your car see-through, and through the other cars (the hider's Shake off).
  // (The car's materials are set to draw solid whatever the mesh's
  // visibility, as the model file says: blended for the moment instead.)
  let ghosted = false;
  const ghostMats = new Map();
  const setGhost = (on) => {
    if (on === ghosted) return;
    ghosted = on;
    for (const m of car.root.getChildMeshes(false)) {
      m.visibility = on ? 0.4 : 1;
      for (const mat of m.material?.subMaterials ?? [m.material]) {
        if (!mat || !("transparencyMode" in mat)) continue;
        if (on) {
          if (!ghostMats.has(mat)) ghostMats.set(mat, mat.transparencyMode);
          mat.transparencyMode = 2; // (Material.MATERIAL_ALPHABLEND)
        } else if (ghostMats.has(mat)) mat.transparencyMode = ghostMats.get(mat);
      }
    }
    if (!on) ghostMats.clear();
  };
  const hideSeek = new HideSeek({
    scene,
    world,
    colliders,
    navigator,
    vehicle,
    traffic,
    audio,
    fuel,
    settings,
    save: saveSettings,
    minimap,
    hooks: {
      entry: () => carEntry,
      toast,
      ready: () => mode === "drive" && !fuel.empty && !swapping && !fading,
      onStart: () => {
        endRaces(true);
        autodriver.stop();
        $("auto-chip").hidden = true;
        guide = null; // (a way you'd picked: the little map shows the players instead)
      },
      // The way to the finish zone (when you hide), on the sat nav like a route you picked.
      guide: (route, name) => {
        if (route) {
          const end = route.points[route.points.length - 1];
          guide = { route, name, progress: 0, x: end.x, z: end.z, hideSeek: true };
        } else if (guide?.hideSeek) guide = null;
      },
      ghost: setGhost,
      kinds: { load: trafficKind, release: releaseKinds },
    },
  });
  // Blue lights and sirens, on any emergency vehicle that's on its way somewhere.
  const beacons = new Beacons(scene, (level, pan) => audio.setSiren(level, pan));
  // ---------- Driving school ----------
  const lessons = new Lessons({
    scene,
    world,
    navigator,
    vehicle,
    traffic,
    lights,
    indicators,
    input: () => input,
    fuel,
    carParks,
    bigShops,
    stations: stations.filter((s) => !s.services),
    home,
    roadworks: () => roadworks.zones,
    beacons,
    settings,
    save: saveSettings,
    hooks: {
      kinds: { load: trafficKind, release: releaseKinds },
      // A lesson's own time of day and weather, until it's put back.
      sky: ({ hour, weather: id }) => {
        const was = { hour: daynight.hour, weather: weather.mode };
        if (hour !== undefined) {
          daynight.hour = hour;
          schoolHour = was.hour;
        }
        if (id) weather.set(id);
        return () => {
          if (hour !== undefined) {
            daynight.hour = was.hour;
            schoolHour = null;
          }
          if (id) weather.set(was.weather);
        };
      },
      place: (x, z, heading) => {
        vehicle.place(x, z, heading);
        chase._first = true;
      },
      toast,
      ready: () => mode === "drive" && !fuel.empty && !swapping && !hideSeek.active,
      onStart: () => {
        endRaces();
        autodriver.stop();
        $("auto-chip").hidden = true;
        damage.repair();
      },
      guide: (route, name) => {
        if (route) {
          const end = route.points[route.points.length - 1];
          guide = { route, name, progress: 0, x: end.x, z: end.z, race: true };
        } else if (guide?.race) guide = null;
      },
      car: () => car,
    },
  });
  // Funfairs, car shows, balloons, fireworks and parades.
  const events = new Events(scene, world, eventGrounds, traffic, people, {
    caster: (m) => csm.addShadowCaster(m, false),
    note: (type, f, v, len) => audio.note(type, f, v, len),
    drum: (v, high) => audio.drum(v, high),
    bang: (v, crackle) => audio.bang(v, crackle),
    toast,
    busy: () => lessons.active || race.state !== "idle" || street.state !== "idle" || hideSeek.active || rescue.state !== "idle" || volcanoRescue.active || finishShow.filming || swapping,
    wide: () => engine.getAspectRatio(chase.camera),
    showable: (id) => id === "gt" || REAL.some((g) => g.model === id),
  });
  // How well you drove, from leaving home to parking there again.
  const driveScore = new DriveScore({
    world,
    vehicle,
    home,
    settings,
    save: saveSettings,
    busy: () => lessons.active || race.state !== "idle" || street.state !== "idle" || hideSeek.active || rescue.state !== "idle" || volcanoRescue.active || finishShow.filming,
    self: () => autodriver.active,
    panelOpen: () => anyPanelOpen() || swapping,
    toast,
  });
  // Opening the map or garage, getting out, being put back on the road...
  // ends whichever race is on. (Hide and seek carries on through a look at
  // the map or being put back on the road: `keepHideSeek`.)
  const endRaces = (keepHideSeek = false) => {
    race.end();
    street.end();
    lessons.end();
    if (!keepHideSeek) hideSeek.end();
  };

  // ---------- Who is where ----------
  let mode = "drive"; // or "foot"
  const playerPos = () => (mode === "drive" || mode === "fly" ? { x: vehicle.x, y: vehicle.y, z: vehicle.z } : { x: people.player.x, y: people.player.y, z: people.player.z });

  // ---------- Photo mode ----------
  // The world pauses (like an open menu) and the camera circles you.
  const photo = new PhotoMode(scene, chase, world, daynight, {
    onLight: () => nightLights.update(daynight.night, false, playerPos(), traffic.cars),
  });
  $("btn-photo").addEventListener("click", () => {
    // (Not at the pump, where the button is hidden too, mid-splash, or while
    // another vehicle is loading.)
    if (mode === "fuel" || vehicle.inWater || swapping) return;
    photo.enter(mode === "foot" ? people.player : vehicle, mode === "foot" ? null : car);
  });

  // ---------- Speed camera photos ----------
  // Taken when a speed trap or a town's speed camera catches you over the
  // limit, and kept in the album (in Settings, or tap the new photo's card).
  const album = new PhotoAlbum({ units: () => settings.units, deliver: (file, say) => photo.deliver(file, say), settings: () => $("settings") });
  let cabinShown = false;
  const photos = new SpeedPhotos(scene, {
    subject: () => vehicle,
    units: () => settings.units,
    clock: () => daynight.clock,
    shutter: () => audio.shutter(),
    // At night the camera's flash lights the car up.
    flash: () => 1 + 0.8 * daynight.night,
    // From outside, your car has its windows (the Driver view takes them out).
    before: () => {
      cabinShown = cabin.shown;
      cabin.setShown(false);
    },
    after: () => cabin.setShown(cabinShown),
    keep: (rec) => album.add(rec),
    open: (rec) => album.view(rec),
  });

  const input = new Input();
  // Back on the road: in the lane at the nearest road point, or the nearest
  // one either way along the road where the car isn't touching a wall or a
  // barrier (a road can end at one, like a drag strip's tyre wall).
  const resetCar = () => {
    endRaces(true);
    volcanoRescue.cancel();
    const { road: r, index } = world.network.nearest(vehicle.x, vehicle.z, vehicle.y);
    const spot = (i) => {
      const [x, z] = r.points[i];
      // (Round a roundabout, facing the way it goes: roundabouts.js.)
      const [tx, tz] = r.tangents[i].map((v) => v * (r.oneWay ?? 1));
      const isl = world.islandAt(x, z);
      const lane = laneOffset(r, i) * (isl && isl.def.drive === "left" ? -1 : 1);
      // (On a junction's apron the road's own height is not what is drawn
      // there, junctions.js: the surface's, nearest that.)
      const px = x + tz * lane;
      const pz = z - tx * lane;
      const onApron = r.trims?.some(([a, b]) => i >= a && i <= b);
      return { x: px, z: pz, heading: Math.atan2(tx, tz), y: onApron ? world.surfaceHeight(px, pz, r.heights[i] + 1.5) : r.heights[i] };
    };
    const clear = ({ x, z, heading, y }) => {
      const s = Math.sin(heading);
      const c = Math.cos(heading);
      // (A little bigger than the car, so it doesn't start pressed against anything.)
      return vehicle.hitOffsets.every((off) => !colliders.resolveCircle(x + s * off, z + c * off, vehicle.hitRadius + 0.4, y));
    };
    let best = spot(index);
    for (let k = 0; k <= 60; k++) {
      const tries = k ? [index - k, index + k] : [index];
      const found = tries.filter((i) => (r.closed || (i >= 0 && i < r.count)) && !r.gone?.[(i + r.count) % r.count]).map((i) => spot((i + r.count) % r.count)).find(clear);
      if (found) {
        best = found;
        break;
      }
    }
    vehicle.place(best.x, best.z, best.heading, best.y);
    damage.repair();
    chase._first = true;
  };
  input.handlers.camera = () => {
    if (photo.active) return;
    toast(chase.cycle());
    settings.cameraMode = chase.mode;
    saveSettings(settings);
  };
  input.handlers.reset = () => mode === "drive" && !photo.active && resetCar();
  input.handlers.any = () => {
    if (autodriver.active && mode === "drive" && !photo.active) {
      autodriver.stop();
      $("auto-chip").hidden = true;
      toast("Self-driving off — you're driving");
    }
  };
  input.attachKeyboard();
  input.attachTouch({
    steerZone: $("steer-zone"),
    wheel: $("wheel"),
    stick: $("stick"),
    stickKnob: $("stick-knob"),
    gas: $("btn-gas"),
    brake: $("btn-brake"),
    reverse: $("btn-reverse"),
    horn: $("btn-horn"),
    look: $("btn-look"),
    launch: $("btn-launch"),
  });
  $("btn-camera").addEventListener("click", () => input.handlers.camera());
  $("btn-reset").addEventListener("click", () => mode === "drive" && resetCar());
  $("btn-time").addEventListener("click", () => {
    const i = TIME_PRESETS.findIndex((p) => p.id === daynight.phase);
    const next = TIME_PRESETS[(i + 1) % TIME_PRESETS.length];
    daynight.jumpTo(next.id);
    settings.hour = schoolHour ?? daynight.hour;
    saveSettings(settings);
    toast(next.name);
  });
  // Mute button (the same switch as Sound in Settings).
  const setSound = (on) => {
    settings.sound = on;
    audio.setEnabled(on);
    if (!on) hush(); // (the voice goes past that volume: voice.js)
    saveSettings(settings);
    $("btn-sound").classList.toggle("muted", !on);
  };
  setSound(settings.sound);
  $("btn-sound").addEventListener("click", () => {
    setSound(!settings.sound);
    toast(settings.sound ? "Sound on" : "Sound off");
  });
  $("btn-weather").addEventListener("click", () => {
    const w = weather.cycle();
    settings.weather = w.id;
    saveSettings(settings);
    toast(w.name);
  });

  // ---------- Getting out and swapping cars ----------
  const setMode = (m) => {
    // (Whisked off somewhere while riding the London Eye: you're off it.)
    if (londonEye.ride && m !== "foot") londonEye.leave();
    if (flights.flight && m !== "fly") leavePlane();
    if (homeParts.inside.on && m !== "foot") {
      homeParts.inside.leave();
      weather.indoors = false;
    }
    if (homeParts.pool.swimming && m !== "foot") homeParts.pool.stop(people.player);
    if (shops.on && m !== "foot") {
      shops.leave();
      weather.indoors = false;
    }
    mode = m;
    const foot = m === "foot";
    input.footMode = foot;
    $("hud").classList.toggle("hud-foot", foot);
    $("hud").classList.toggle("hud-fuel", m === "fuel");
    $("hud").classList.toggle("hud-fly", m === "fly");
    // (An <svg> ignores the `hidden` property, so use display.)
    $("wheel").style.display = m === "drive" ? "" : "none";
    $("stick").hidden = !foot;
    people.player.hidden = !foot;
    chase._first = true;
  };
  // ---------- Flying to another country (flight.js) ----------
  // Stopped anywhere at an airport: Fly somewhere, then pick where. The
  // picture fades out, and you're in your seat at the end of the runway.
  const flyPanel = $("fly-panel");
  let fading = false;
  const fade = (then) => {
    if (fading) return;
    fading = true;
    $("fade").classList.add("on");
    setTimeout(() => {
      then();
      $("fade").classList.remove("on");
      fading = false;
    }, 650);
  };
  const flyTo = (from, to) => {
    endRaces();
    autodriver.stop();
    $("auto-chip").hidden = true;
    guide = null;
    flights.start(from, to);
    setMode("fly");
    car.root.setEnabled(false);
    $("fly-chip").hidden = false;
  };
  // Off the plane, wherever it is: the car is yours to drive again.
  const leavePlane = () => {
    const to = flights.finish();
    $("fly-chip").hidden = true;
    audio.setJet(0, true);
    car.root.setEnabled(true);
    chase.camera.maxZ = preset.viewDistance;
    chase.camera.upVector.set(0, 1, 0);
    weather.indoors = false;
    return to;
  };
  const land = () => {
    if (!flights.flight) return;
    const to = leavePlane();
    traffic.clearAround(to.spot.x, to.spot.z, 45);
    vehicle.place(to.spot.x, to.spot.z, to.spot.heading, to.ground + 1);
    setMode("drive");
    toast(`Welcome to ${to.name}`);
  };
  $("btn-fly").addEventListener("click", () => {
    const from = flights.at(vehicle.x, vehicle.z);
    if (!from || mode !== "drive") return;
    const list = $("fly-list");
    list.innerHTML = "";
    for (const to of airports) {
      if (to === from) continue;
      button(list, `<img src="${COUNTRIES.find((c) => c.id === to.island).flag}" alt=""><span>${to.def.name}<small>${to.name}</small></span>`, () => {
        flyPanel.hidden = true;
        fade(() => flyTo(from, to));
      });
    }
    flyPanel.hidden = false;
  });
  $("btn-fly-close").addEventListener("click", () => (flyPanel.hidden = true));
  $("btn-fly-view").addEventListener("click", () => flights.flight && flights.nextView());
  $("btn-fly-skip").addEventListener("click", () => fade(land));
  let flyDrag = null;
  canvas.addEventListener("pointerdown", (e) => mode === "fly" && (flyDrag = [e.pointerId, e.clientX, e.clientY]));
  canvas.addEventListener("pointermove", (e) => {
    if (!flyDrag || flyDrag[0] !== e.pointerId) return;
    flights.drag(flyDrag[1] - e.clientX, flyDrag[2] - e.clientY);
    flyDrag = [e.pointerId, e.clientX, e.clientY];
  });
  for (const t of ["pointerup", "pointercancel"]) canvas.addEventListener(t, () => (flyDrag = null));
  // Once a frame while you're aboard.
  const fly = (dt) => {
    flights.update(dt);
    const f = flights.flight;
    const p = flights.plane.root.position;
    // (Your car goes along in the hold: everything that follows it follows the plane.)
    vehicle.x = p.x;
    vehicle.y = p.y;
    vehicle.z = p.z;
    vehicle.heading = flights.plane.root.rotation.y;
    vehicle.vx = vehicle.vz = vehicle.vy = 0;
    vehicle.inWater = false;
    const inside = VIEWS[flights.view] === "Window";
    weather.indoors = inside;
    audio.setJet(flights.noise, inside);
    const text = f.stage ?? `Flying to ${f.to.def.name}`;
    if ($("fly-text").textContent !== text) $("fly-text").textContent = text;
    if (f.done && !fading) fade(land);
  };
  let nearbyCar = null;
  let eyeYaw = Math.PI; // which way you look from a pod (south, over the town, to begin with)
  let eyePitch = -0.12;
  const refuel = new Refuel(scene, world, people);

  // ---------- Out of fuel: calling for help ----------
  // A road service truck comes along the roads and fills you up for free.
  // Come close to a volcano and it wakes up (world/volcanoes.js). If the lava
  // or a flying rock gets you, you're stuck till you call for help (below).
  const volcanoes = new Volcanoes(
    scene,
    world,
    {
      toast,
      boom: (loud) => audio.boom(loud),
      caught: (v, how, from) => {
        endRaces();
        rescue.cancel();
        autodriver.stop();
        $("auto-chip").hidden = true;
        if (how === "rock") {
          audio.crash(1);
          chase.shake = 1;
          if (mode === "drive") {
            // (A dent where it hit.)
            const s = Math.sin(vehicle.heading);
            const c = Math.cos(vehicle.heading);
            const dx = from.x - vehicle.x;
            const dz = from.z - vehicle.z;
            const l = Math.hypot(dx, dz) || 1;
            const half = car.geometry.halfWidth ?? 1;
            const lx = Math.max(-half, Math.min(half, dx * c - dz * s));
            const lz = dx * s + dz * c;
            damage.hit({ x: from.x, y: vehicle.y + 1, z: from.z, nx: -dx / l, nz: -dz / l, lx, lz, nlx: -(dx * c - dz * s) / l, nlz: -(dx * s + dz * c) / l, speed: 11 });
          }
        } else audio.splash();
        volcanoRescue.caught(v, how, playerPos());
      },
    },
    level !== "low",
  );
  // Stuck there: a fire engine and an ambulance come when you call (volcanoRescue.js).
  const volcanoRescue = new VolcanoRescue({
    scene,
    world,
    traffic,
    beacons,
    volcanoes,
    hooks: {
      kinds: { load: trafficKind, release: releaseKinds },
      toast,
      spray: (level) => audio.setSpray(level),
      safe: (v, then) =>
        fade(() => {
          if (mode === "foot") setMode("drive");
          autodriver.stop();
          $("auto-chip").hidden = true;
          // (Facing out, so in the other lane from the one you'd drive in by.)
          vehicle.place(2 * v.spot.roadX - v.spot.x, 2 * v.spot.roadZ - v.spot.z, v.spot.heading + Math.PI, v.spot.y);
          damage.repair();
          chase._first = true;
          then();
        }),
    },
  });
  const rescue = new Rescue({
    world,
    navigator,
    vehicle,
    traffic,
    fuel,
    lights,
    colliders,
    hooks: {
      kinds: { load: trafficKind, release: releaseKinds },
      camera: () => chase.camera,
      toast,
      call: () => {
        if (!fuel.empty || mode === "fuel" || photo.active) return;
        endRaces();
        autodriver.stop();
        $("auto-chip").hidden = true;
        rescue.call();
      },
      filled: () => {
        settings.fuel = fuel.level;
        saveSettings(settings);
      },
    },
  });
  let wasEmpty = fuel.empty;
  $("btn-fuel").addEventListener("click", () => {
    const at = pumpSpotAt(stations, vehicle);
    if (!at || mode !== "drive" || race.active || street.active || hideSeek.active) return;
    if (fuel.level > 0.99) {
      toast(fuel.electric ? "Already fully charged" : "Your tank is already full");
      return;
    }
    autodriver.stop();
    $("auto-chip").hidden = true;
    rescue.cancel();
    setMode("fuel");
    $("fuel-chip").hidden = false;
    refuel.start({
      station: at.station,
      vehicle,
      fuel,
      onDone: () => {
        $("fuel-chip").hidden = true;
        setMode("drive");
        settings.fuel = fuel.level;
        saveSettings(settings);
        toast(fuel.electric ? "Fully charged" : "Full tank");
      },
    });
  });
  $("btn-fuel-skip").addEventListener("click", () => refuel.skip());
  // The London Eye: get on (on foot, by its platform), and off again any time.
  const leaveEye = () => {
    const at = londonEye.leave();
    const p = people.player;
    p.x = at.x;
    p.z = at.z;
    p.y = world.surfaceHeight(at.x, at.z);
    p.heading = at.heading;
    p.hidden = false;
    chase.footYaw = at.heading;
    chase._first = true;
    eyeYaw = Math.PI;
  };
  // Your house: in through the front door (on foot, on the porch) and out again.
  const leaveHouse = () => {
    homeParts.inside.leave();
    weather.indoors = false;
    const p = people.player;
    p.x = homeParts.door.x;
    p.z = homeParts.door.z;
    p.y = world.surfaceHeight(p.x, p.z);
    p.heading = homeParts.door.heading;
    p.hidden = false;
    chase.footYaw = p.heading;
    chase._first = true;
  };
  // A shop in town: in through its door, and out again onto the pavement.
  let shopLightsSet = false;
  const enterShop = (s) => {
    // (Only the shop's own lamps light it: no street lamps or headlights
    // through the walls. They light the people in it too.)
    if (!shopLightsSet) {
      shopLightsSet = true;
      for (const l of scene.lights) if (!shops.lights.includes(l)) l.excludedMeshes.push(...shops.meshes);
    }
    for (const l of shops.lights) l.includedOnlyMeshes = [...shops.meshes, ...people.meshList];
    shops.enter(s);
    weather.indoors = true;
    people.player.hidden = true;
    toast(`Welcome to ${s.name}`);
  };
  const leaveShop = () => {
    const at = shops.leave();
    weather.indoors = false;
    const p = people.player;
    p.x = at.x;
    p.z = at.z;
    p.y = world.surfaceHeight(at.x, at.z);
    p.heading = at.heading;
    p.hidden = false;
    chase.footYaw = at.heading;
    chase._first = true;
  };
  $("btn-house").addEventListener("click", () => {
    if (mode !== "foot" || londonEye.ride || homeParts.inside.on || shops.on) return;
    const s = shops.near(people.player.x, people.player.z);
    if (s) {
      enterShop(s);
      return;
    }
    if (homeParts.nearDoor(people.player.x, people.player.z)) {
      homeParts.inside.enter();
      weather.indoors = true;
      people.player.hidden = true;
      toast("Push the stick to walk, sideways to turn");
    }
  });
  // Indoors: the buttons for what you can do where you stand (sit, lie down,
  // the TV, the stairs...). Some need the rest of the game: going out, the
  // garage, and sleeping, which moves the clock on to seven in the morning.
  let houseShown = "";
  const houseAct = (id) => {
    if (id.startsWith("shop:")) {
      const did = shops.act(id);
      if (did === "outside") leaveShop();
      else if (did?.toast) toast(did.toast);
      if (did?.sound) audio[did.sound]();
      return;
    }
    if (id.startsWith("pool")) {
      homeParts.pool.act(id, people.player);
      chase._first = true;
      return;
    }
    const did = homeParts.inside.act(id);
    if (did === "outside") leaveHouse();
    else if (did === "garage") $("btn-garage").click();
    else if (did === "sleep") {
      daynight.hour = 7;
      daynight.update(0);
      settings.hour = schoolHour ?? daynight.hour;
      saveSettings(settings);
      homeParts.inside.act("stand");
      toast("Good morning. It's seven o'clock");
    } else if (did?.toast) toast(did.toast);
  };
  const houseHud = () => {
    const box = $("house-actions");
    const acts = mode !== "foot" || londonEye.ride ? [] : shops.on ? shops.actions() : homeParts.inside.on ? homeParts.inside.actions() : homeParts.pool.actions(people.player);
    const key = acts.map((a) => `${a.id}|${a.label}`).join(";");
    if (key === houseShown) return;
    houseShown = key;
    box.hidden = !acts.length;
    box.innerHTML = "";
    for (const a of acts) {
      const b = document.createElement("button");
      b.textContent = a.label;
      b.addEventListener("click", () => houseAct(a.id));
      box.appendChild(b);
    }
  };
  $("btn-ride").addEventListener("click", () => {
    if (mode !== "foot") return;
    if (londonEye.ride) leaveEye();
    else if (londonEye.canBoard(people.player.x, people.player.z)) {
      londonEye.board();
      people.player.hidden = true;
      toast("Drag the stick to look around");
    }
  });
  $("btn-action").addEventListener("click", async () => {
    if (swapping) return;
    if (volcanoRescue.holding) {
      toast("Stay where you are! Help will get you out");
      return;
    }
    if (mode === "drive") {
      endRaces();
      // Step out on the driver's side. If that spot is far below the car (off
      // the edge of a bridge deck), try the other side, then right beside the
      // car, so you never drop into the sea.
      const lx = -Math.cos(vehicle.heading);
      const lz = Math.sin(vehicle.heading);
      const half = car.geometry.halfWidth ?? 1;
      let px = vehicle.x, pz = vehicle.z, py = vehicle.y;
      for (const out of [half + 0.8, -(half + 0.8), half + 0.2, -(half + 0.2)]) {
        const x = vehicle.x + lx * out;
        const z = vehicle.z + lz * out;
        const y = world.getHeight(x, z, vehicle.y);
        if (Math.abs(y - vehicle.y) < 2) { px = x; pz = z; py = y; break; }
      }
      people.player.x = px;
      people.player.z = pz;
      people.player.y = py;
      people.player.heading = vehicle.heading;
      chase.footYaw = vehicle.heading;
      autodriver.stop();
      $("auto-chip").hidden = true;
      setMode("foot");
      return;
    }
    if (!nearbyCar) return;
    if (nearbyCar !== "own") {
      // Swap: your old vehicle is left parked here, you take this one.
      const t = nearbyCar;
      const left = { x: vehicle.x, z: vehicle.z, heading: vehicle.heading, colour: paint?.colour ?? [0.6, 0.6, 0.6], kind: carEntry.model ?? "gt" };
      const entry = t.gold ? GOLD : (GARAGE.find((g) => g.model && g.model === t.type.id) ?? GARAGE[0]);
      swapping = true;
      try {
        await swapCar(entry, entry.model || t.gold ? null : { colour: t.colour, metallic: 0.75, roughness: 0.22 });
        traffic.remove(t);
        vehicle.place(t.x, t.z, t.yaw);
        traffic.addParked(left.x, left.z, left.heading, left.colour, await trafficKind(left.kind)).abandoned = true;
      } finally {
        swapping = false;
      }
      // Someone else's vehicle: the tank (or battery) is part full. (The elf's present is yours to keep.)
      fuel.level = t.gold ? 1 : 0.35 + Math.random() * 0.6;
      if (t.gold) {
        settings.car = GOLD.id;
        settings.goldCar = true;
        saveSettings(settings);
      }
      rescue.cancel();
      toast(`${entry.model || t.gold ? entry.name : "New car"}${fuel.electric ? " (electric)" : ""} — enjoy!`);
    }
    setMode("drive");
  });

  // ---------- Big map ----------
  const mapPanel = $("map-panel");
  const bigmap = new BigMap($("bigmap"), mapImage, (x, z) => pickDestination(x, z, "Picked spot"));
  function pickDestination(x, z, name, station = null) {
    const p = playerPos();
    let route = null;
    if (station?.services) {
      // Motorway services: the ones on your side of the road, the way you come.
      for (const s of services.filter((q) => q.road === station.road)) {
        const r = navigator.route(p.x, p.z, s.ox, s.oz, p.y);
        const points = r && servicesApproach(r.points, s);
        if (points && (!route || r.length < route.length)) route = Object.assign(r, { points });
      }
    }
    route ??= navigator.route(p.x, p.z, station ? station.ox : x, station ? station.oz : z, p.y);
    if (!route) return;
    // To a fuel station: turn in and stop at a pump.
    if (station && !station.services) route.points = stationApproach(route.points, station);
    const end = route.points[route.points.length - 1];
    picked = { route, name, x: end.x, z: end.z };
    bigmap.route = route;
    bigmap.destination = picked;
    bigmap.draw();
    $("route-info").textContent = `${name} · ${(route.length / 1000).toFixed(1)} km`;
    $("btn-drive-there").disabled = mode !== "drive";
    $("btn-show-route").disabled = false;
    $("btn-clear-route").disabled = false;
  }
  // Fuel stations: the nearest one, then each by name.
  setFuelStations(stations);
  const nearestStation = () => {
    const p = playerPos();
    return stations.filter((s) => !s.services).reduce((best, s) => (!best || Math.hypot(s.x - p.x, s.z - p.z) < Math.hypot(best.x - p.x, best.z - p.z) ? s : best), null);
  };
  // (Listed under their country, so "Fuel station · Britain north" shows as "North".)
  const shortName = (s) => {
    const n = s.name.replace("Fuel station · ", "").replace(`${s.island.name} `, "");
    return n[0].toUpperCase() + n.slice(1);
  };
  for (const s of stations) if (!s.services || s.services.dir > 0) PLACES.push({ name: shortName(s), country: s.island.name, x: s.x, z: s.z, station: s });
  // Car parks: listed with the towns.
  for (const p of carParks) PLACES.push({ name: p.name, country: p.island.name, x: p.ox, z: p.oz, carPark: p });
  // The big shops: a list of their own, and badges on the maps.
  setBigShops(bigShops);
  for (const s of bigShops) PLACES.push({ name: s.name, country: s.island.name, x: s.ox, z: s.oz, shop: s });
  setZoos(zoos);
  for (const z of zoos) PLACES.push({ name: z.name, country: z.island.name, x: z.ox, z: z.oz, zoo: z });
  // The funfairs and car shows: a list of their own, and stars on the maps.
  setEvents(eventGrounds);
  for (const g of eventGrounds) PLACES.push({ name: g.name, country: g.island.name, x: g.ox, z: g.oz, event: g });
  // Running tracks: listed with the towns too.
  for (const t of runningTracks) PLACES.push({ name: t.name, country: t.island.name, x: t.ox, z: t.oz, track: t });
  // The forest tracks: to the way in at one end.
  for (const t of world.forests) PLACES.push({ name: t.name, country: world.islandById(t.island).def.name, x: t.line[0].x, z: t.line[0].z, forest: t });
  // The thin country lanes, the same way; and the alleys in the towns.
  for (const t of world.lanes) PLACES.push({ name: t.name, country: world.islandById(t.island).def.name, x: t.line[0].x, z: t.line[0].z, narrow: t });
  for (const a of world.alleys) PLACES.push({ name: a.name, country: world.islandById(a.island).def.name, x: a.x, z: a.from, narrow: a });
  for (const v of volcanoList) PLACES.push({ name: v.name, country: v.def.name, x: v.spot.roadX, z: v.spot.roadZ, volcano: v });
  for (const a of airports) PLACES.push({ name: a.name, country: a.def.name, x: a.spot.roadX, z: a.spot.roadZ, airport: a });
  // Drag strips: picking one drives you into its staging box.
  setDragStrips(strips);
  for (const s of strips) {
    const country = world.islandById(s.island).def.name;
    const where = s.name.replace("Drag strip · ", "").replace(`${country} `, "");
    PLACES.push({ name: `${where[0].toUpperCase()}${where.slice(1)} strip`, country, x: s.tx, z: s.tz, strip: s });
  }
  // Street races: picking one drives you to its start gate.
  setStreetRaces(streetRaces);
  for (const r of streetRaces) PLACES.push({ name: r.name, country: r.country, x: r.tx, z: r.tz, street: r });
  // Speed traps: picking one takes you to its line.
  setSpeedTraps([...traps, ...townCameras]);
  for (const t of traps) PLACES.push({ name: t.name, country: world.islandById(t.island).def.name, x: t.x, z: t.z, trap: t });
  // Places, a country at a time: pick a country, then its landmarks, towns or
  // fuel stations. Starts on the country you're in.
  const COUNTRIES = world.islands.map((isl) => ({ id: isl.def.id, name: isl.def.name, x: isl.def.cx, z: isl.def.cz, flag: flagPicture(isl.def.id) }));
  const KINDS = [
    ["landmark", "Landmarks"],
    ["town", "Towns"],
    ["fuel", "Fuel"],
    ["shop", "Shops"],
    ["zoo", "Zoos"],
    ["event", "Events"],
    ["race", "Races"],
    ["airport", "Airports"],
    ["narrow", "Narrow roads"],
  ];
  const kindOf = (p) => (p.strip || p.street || p.trap ? "race" : p.station ? "fuel" : p.shop ? "shop" : p.zoo ? "zoo" : p.event ? "event" : p.airport ? "airport" : p.narrow ? "narrow" : p.landmark || p.volcano || p.forest ? "landmark" : "town");
  let placeCountry = COUNTRIES[0];
  let placeKind = "landmark";
  const button = (parent, html, onClick, on = false) => {
    const b = document.createElement("button");
    b.innerHTML = html;
    if (on) b.className = "on";
    b.addEventListener("click", onClick);
    parent.appendChild(b);
    return b;
  };
  const row = (parent, cls) => {
    const d = document.createElement("div");
    d.className = cls;
    parent.appendChild(d);
    return d;
  };
  const renderPlaces = () => {
    const box = $("places");
    box.innerHTML = "";
    const quick = row(box, "place-quick");
    button(quick, `Home<small>Your house and garage</small>`, () => {
      pickDestination(home.roadX, home.roadZ, "Home");
      bigmap.centreOn(home.x, home.z);
    });
    button(quick, `Nearest fuel station<small>Fill up or charge</small>`, () => {
      const s = nearestStation();
      if (!s) return;
      pickDestination(s.x, s.z, s.name, s);
      bigmap.centreOn(s.x, s.z);
    });
    const countries = row(box, "place-countries");
    for (const c of COUNTRIES) {
      button(countries, `<img src="${c.flag}" alt="">${c.name}`, () => {
        placeCountry = c;
        bigmap.centreOn(c.x, c.z);
        renderPlaces();
      }, c === placeCountry);
    }
    const kinds = row(box, "place-kinds");
    // (Only the kinds this country has.)
    const has = (k) => PLACES.some((q) => q.country === placeCountry.name && kindOf(q) === k);
    if (!has(placeKind)) placeKind = "landmark";
    for (const [k, label] of KINDS) {
      if (!has(k)) continue;
      button(kinds, label, () => {
        placeKind = k;
        renderPlaces();
      }, k === placeKind);
    }
    const list = row(box, "place-list");
    const me = playerPos();
    for (const p of PLACES.filter((q) => q.country === placeCountry.name && kindOf(q) === placeKind)) {
      const km = Math.hypot(p.x - me.x, p.z - me.z) / 1000;
      // (A drag strip also shows your best time and closest brake test stop
      // there, and your best medal; a speed trap your best speed.)
      const best = p.strip ? [race.bestText(p.strip), race.brakeText(p.strip)].filter(Boolean).join(" · ") : p.street ? street.bestText(p.street) : p.trap ? speedTraps.bestText(p.trap) : "";
      const medal = p.strip || p.street ? settings.races[(p.strip ?? p.street).id]?.medal : null;
      const what = p.forest ? `Forest track, ${Math.round(p.forest.length / 10) * 10} m · ` : p.street ? `${p.street.id.startsWith("track-") ? "Race track" : "Street race"}, ${(p.street.length / 1000).toFixed(1)} km · ` : "";
      button(list, `${p.name}<small>${what}${km < 1 ? "Under 1 km away" : `${km.toFixed(1)} km away`}${best ? ` · ${best}` : ""}${medal ? `<i class="medal-dot ${medal}"></i>` : ""}</small>`, () => {
        pickDestination(p.x, p.z, p.station?.name ?? p.strip?.name ?? p.name, p.station ?? null);
        bigmap.centreOn(p.x, p.z);
      });
    }
  };
  renderPlaces();
  $("minimap").addEventListener("click", () => {
    endRaces(true);
    mapPanel.hidden = false;
    // Start on the country you're in (on a bridge, keep the last one).
    const here = playerPos();
    const isl = world.islandAt(here.x, here.z);
    placeCountry = COUNTRIES.find((c) => c.id === isl?.def.id) ?? placeCountry;
    renderPlaces();
    const p = playerPos();
    bigmap.route = guide?.route ?? null;
    bigmap.destination = guide ? { x: guide.x, z: guide.z } : null;
    bigmap.open({ x: p.x, z: p.z, heading: mode === "drive" ? vehicle.heading : people.player.heading });
  });
  $("btn-zoom-in").addEventListener("click", () => bigmap.zoomBy(1.4));
  $("btn-zoom-out").addEventListener("click", () => bigmap.zoomBy(1 / 1.4));
  $("btn-zoom-me").addEventListener("click", () => {
    const p = playerPos();
    bigmap.centreOn(p.x, p.z);
  });
  $("btn-map-close").addEventListener("click", () => (mapPanel.hidden = true));
  $("btn-show-route").addEventListener("click", () => {
    if (!picked) return;
    guide = { ...picked, progress: 0 };
    mapPanel.hidden = true;
    toast(`Showing the way to ${picked.name}`);
  });
  $("btn-drive-there").addEventListener("click", () => {
    if (!picked || mode !== "drive") return;
    if (hideSeek.active) {
      toast("No self-driving in hide and seek: you drive!");
      return;
    }
    if (fuel.empty) {
      toast(fuel.electric ? "Out of charge. Call for help first" : "Out of fuel. Call for help first");
      return;
    }
    guide = { ...picked, progress: 0 };
    autodriver.start(picked.route);
    $("auto-text").textContent = `Self-driving to ${picked.name}`;
    $("auto-chip").hidden = false;
    mapPanel.hidden = true;
  });
  $("btn-clear-route").addEventListener("click", () => {
    guide = null;
    picked = null;
    autodriver.stop();
    $("auto-chip").hidden = true;
    bigmap.route = null;
    bigmap.destination = null;
    bigmap.draw();
    $("route-info").textContent = "";
    for (const id of ["btn-drive-there", "btn-show-route", "btn-clear-route"]) $(id).disabled = true;
  });
  $("btn-auto-stop").addEventListener("click", () => {
    autodriver.stop();
    $("auto-chip").hidden = true;
    toast("Self-driving off — you're driving");
  });

  // ---------- Garage ----------
  // Every vehicle is free to drive: tap one to swap to it.
  const garagePanel = $("garage-panel");
  const drive = async (g, card) => {
    if (swapping || g === carEntry) return;
    swapping = true;
    card?.classList.add("loading");
    try {
      await swapCar(g);
      fuel.level = 1;
      rescue.cancel();
      settings.car = g.id;
      saveSettings(settings);
    } catch (err) {
      console.warn("couldn't load", g.id, err);
      toast("Couldn't load that one — try again");
    } finally {
      swapping = false;
      renderGarage();
    }
  };
  // The garage is laid out like a car show: brands down the side (with how
  // many of each), the kind of car and its country along the top, and a
  // choice of order. The real cars show their brand, model and year; every
  // card shows power, 0-100 (or 0-60) and top speed as the game drives it.
  const OTHER = "Other cars";
  const SERVICE = "Service vehicles";
  const brandOf = (g) => g.brand ?? (g.kind === "service" ? SERVICE : OTHER);
  const SORTS = [
    ["name", "Name"],
    ["power", "Power"],
    ["year", "Year"],
  ];
  const show = { brand: null, kind: null, country: null, sort: "name" };
  const chip = (parent, label, on, onClick) => {
    const b = document.createElement("button");
    b.className = "pick" + (on ? " on" : "");
    b.textContent = label;
    b.addEventListener("click", onClick);
    parent.appendChild(b);
  };
  const statLine = (g) => {
    const p = figures(g);
    const mph = settings.units === "mph";
    const top = mph ? `${Math.round(p.topKmh * 0.621371)} mph` : `${p.topKmh} km/h`;
    const sprint = mph ? `0–${p.slow ? 50 : 60} in ${p.zeroTo60.toFixed(1)}` : `0–${p.slow ? 80 : 100} in ${p.zeroTo100.toFixed(1)}`;
    return `${p.hp.toLocaleString("en-GB")} hp · ${sprint} s · ${top}`;
  };
  const sorted = (list) => {
    const by = {
      power: (a, b) => figures(b).hp - figures(a).hp,
      name: (a, b) => a.name.localeCompare(b.name),
      year: (a, b) => (b.year ?? 0) - (a.year ?? 0) || a.name.localeCompare(b.name),
    }[show.sort];
    return [...list].sort(by);
  };
  const renderGarage = () => {
    // Brands, with how many cars each has (the real brands A to Z, then the rest).
    const brands = $("garage-brands");
    brands.innerHTML = "";
    const count = new Map();
    const mine = GARAGE.filter((g) => !g.gift || settings.goldCar);
    for (const g of mine) count.set(brandOf(g), (count.get(brandOf(g)) ?? 0) + 1);
    const names = [...count.keys()].filter((b) => b !== OTHER && b !== SERVICE).sort((a, b) => a.localeCompare(b));
    const brandButton = (label, value, n) => {
      const b = document.createElement("button");
      if (show.brand === value) b.className = "on";
      const name = document.createElement("span");
      name.textContent = label;
      const many = document.createElement("small");
      many.textContent = n;
      b.append(name, many);
      b.addEventListener("click", () => {
        show.brand = value;
        renderGarage();
        $("garage-list").scrollTop = 0;
      });
      brands.appendChild(b);
    };
    brandButton("All cars", null, mine.length);
    for (const name of [...names, OTHER, SERVICE]) if (count.has(name)) brandButton(name, name, count.get(name));

    // Kind of car and country: only the ones the chosen brand has.
    const inBrand = mine.filter((g) => !show.brand || brandOf(g) === show.brand);
    const kinds = [...new Set(inBrand.map((g) => g.class).filter(Boolean))].sort();
    const countries = [...new Set(inBrand.map((g) => g.country).filter(Boolean))].sort();
    if (show.kind && !kinds.includes(show.kind)) show.kind = null;
    if (show.country && !countries.includes(show.country)) show.country = null;
    const kindRow = $("garage-kinds");
    kindRow.innerHTML = "";
    kindRow.hidden = kinds.length < 2;
    chip(kindRow, "Every kind", !show.kind, () => ((show.kind = null), renderGarage()));
    for (const k of kinds) chip(kindRow, k, show.kind === k, () => ((show.kind = k), renderGarage()));
    const countryRow = $("garage-countries");
    countryRow.innerHTML = "";
    countryRow.hidden = countries.length < 2;
    chip(countryRow, "Every country", !show.country, () => ((show.country = null), renderGarage()));
    for (const c of countries) chip(countryRow, c, show.country === c, () => ((show.country = c), renderGarage()));
    const sortRow = $("garage-sort");
    sortRow.innerHTML = "";
    for (const [k, label] of SORTS) chip(sortRow, label, show.sort === k, () => ((show.sort = k), renderGarage()));

    const list = $("garage-list");
    list.innerHTML = "";
    const cars = sorted(inBrand.filter((g) => (!show.kind || g.class === show.kind) && (!show.country || g.country === show.country)));
    $("garage-count").textContent = `${cars.length} ${cars.length === 1 ? "car" : "cars"}`;
    for (const g of cars) {
      const card = document.createElement("button");
      card.className = "car-card" + (g === carEntry ? " on" : "");
      const tag = g === carEntry ? `<span class="tag now">Driving</span>` : "";
      card.innerHTML = `
        <img class="thumb${g === GOLD ? " gold" : ""}" src="assets/vehicles/thumbs/${g.model ?? "concept"}.webp" alt="" loading="lazy">
        <div class="brand"></div>
        <div class="name"></div>
        <div class="trim"></div>
        <div class="figures">${statLine(g)}</div>
        <div class="card-foot">${tag}</div>`;
      card.querySelector(".brand").textContent = g.brand ?? (g.kind === "service" ? "Service vehicle" : "Game car");
      card.querySelector(".name").textContent = g.brand ? g.modelName : g.name;
      card.querySelector(".trim").textContent = g.real ? `${g.year} · ${g.class} · ${g.country}` : `${g.trim} · ${g.electric ? "Electric" : "Petrol"}`;
      card.addEventListener("click", () => drive(g, card));
      list.appendChild(card);
    }
  };
  // The real cars' credits, in the Settings panel (from the same list as the garage).
  for (const g of REAL) {
    const c = g.credit;
    const link = (text, url) => {
      const a = document.createElement("a");
      a.href = url;
      a.target = "_blank";
      a.rel = "noopener";
      a.textContent = text;
      return a;
    };
    const li = document.createElement("li");
    li.append(`${g.name}: "`, link(c.title, c.url), `" by ${c.author} (${c.license})`);
    if (c.via) li.append(`, from a copy uploaded as "`, link(c.via.title, c.via.url), `" by ${c.via.author}`);
    $("credit-cars").appendChild(li);
  }
  $("btn-garage").addEventListener("click", () => {
    endRaces();
    renderGarage();
    garagePanel.hidden = false;
  });
  $("btn-garage-close").addEventListener("click", () => (garagePanel.hidden = true));
  // At home, stopped on the drive: the garage opens from there too.
  $("btn-home").addEventListener("click", () => $("btn-garage").click());
  $("btn-hide").addEventListener("click", () => {
    if (!hideSeek.active) endRaces();
    hideSeek.open();
  });
  $("btn-lessons").addEventListener("click", () => {
    endRaces();
    lessons.open();
  });

  // ---------- Settings panel ----------
  const panel = $("settings");
  const markSeg = (id, value) => {
    for (const b of $(id).querySelectorAll("button")) b.classList.toggle("on", b.dataset.v === value);
  };
  for (const w of [{ id: "auto", name: "Auto" }, ...WEATHERS]) {
    const b = document.createElement("button");
    b.dataset.v = w.id;
    b.textContent = w.name;
    $("seg-weather").appendChild(b);
  }
  for (const s of [{ id: "auto", name: "By the date" }, ...SEASONS]) {
    const b = document.createElement("button");
    b.dataset.v = s.id;
    b.textContent = s.name;
    $("seg-season").appendChild(b);
  }
  const levelName = (l) => l[0].toUpperCase() + l.slice(1);
  const refreshPanel = () => {
    markSeg("seg-graphics", settings.graphics);
    markSeg("seg-units", settings.units);
    markSeg("seg-fuel", settings.fuelMode);
    markSeg("seg-fps", settings.showFps ? "on" : "off");
    markSeg("seg-sound", settings.sound ? "on" : "off");
    markSeg("seg-weather", weather.mode);
    markSeg("seg-season", seasons.choice);
    $("graphics-note").textContent =
      settings.graphics === "auto" ? `Auto picked ${levelName(level)} for this device.` : "Changing this restarts the game.";
    $("unit").textContent = settings.units === "mph" ? "mph" : "km/h";
    $("fps").hidden = !settings.showFps;
  };
  $("btn-settings").addEventListener("click", () => {
    refreshPanel();
    panel.hidden = false;
  });
  $("btn-close").addEventListener("click", () => {
    panel.hidden = true;
    $("report-box").hidden = true;
    $("btn-report").textContent = "Show";
  });
  // Problem report (report.js): shown in the panel, to screenshot or copy.
  $("btn-report").addEventListener("click", () => {
    const box = $("report-box");
    box.hidden = !box.hidden;
    $("btn-report").textContent = box.hidden ? "Show" : "Hide";
    if (!box.hidden) $("report-text").textContent = report.text();
  });
  $("btn-report-copy").addEventListener("click", async () => {
    const text = report.text();
    $("report-text").textContent = text;
    const btn = $("btn-report-copy");
    try {
      await navigator.clipboard.writeText(text);
      btn.textContent = "Copied";
    } catch {
      // (No clipboard: select the text, so it can be copied by hand.)
      const range = document.createRange();
      range.selectNodeContents($("report-text"));
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      btn.textContent = "Selected: copy it from the menu";
    }
    setTimeout(() => (btn.textContent = "Copy"), 2500);
  });
  const onSeg = (id, fn) =>
    $(id).addEventListener("click", (e) => {
      const v = e.target.closest("button")?.dataset.v;
      if (v) fn(v);
      saveSettings(settings);
      refreshPanel();
    });
  onSeg("seg-graphics", (v) => {
    if (v === settings.graphics) return;
    settings.graphics = v;
    forgetFailures();
    saveSettings(settings);
    $("graphics-note").textContent = "Restarting…";
    setTimeout(() => location.reload(), 250);
  });
  onSeg("seg-units", (v) => (settings.units = v));
  onSeg("seg-fuel", (v) => {
    settings.fuelMode = v;
    fuel.auto = v === "auto";
    // (Auto tops the tank up by itself, so help isn't needed.)
    if (fuel.auto) rescue.cancel();
  });
  onSeg("seg-fps", (v) => (settings.showFps = v === "on"));
  onSeg("seg-sound", (v) => setSound(v === "on"));
  onSeg("seg-weather", (v) => {
    weather.set(v);
    settings.weather = v;
  });
  onSeg("seg-season", (v) => {
    setSeason(v);
    settings.season = v;
  });
  refreshPanel();

  // ---------- Auto graphics: step down if the frame rate is low ----------
  const monitor = { warm: 6, time: 0, frames: 0, slow: 0 };
  const anyPanelOpen = () => !panel.hidden || !mapPanel.hidden || !garagePanel.hidden || !flyPanel.hidden || !lessons.menu.hidden || !lessons.result.hidden || !driveScore.panel.hidden || photo.active || album.open;
  const stepDown = () => {
    const i = LEVELS.indexOf(level);
    if (i > 0) {
      level = LEVELS[i - 1];
      preset = { ...PRESETS[level], trees: preset.trees, rocks: preset.rocks };
      cover.setEnabled(level !== "low");
      wild.setEnabled(level !== "low");
      fields.setEnabled(level !== "low");
      // (Off before the effects are rebuilt, which would put it first in line.)
      if (edgeBlur && !preset.edgeBlur) {
        edgeBlur.dispose();
        edgeBlur = null;
      }
      applyScale();
      applyEffects();
      chase.camera.maxZ = preset.viewDistance;
      // Not saved: next launch checks again (e.g. once Low Power Mode is off).
      toast(`Graphics set to ${levelName(level)} so it runs smoothly`);
      report.add("info", `Auto graphics stepped down to ${levelName(level)}`);
      picture.watch();
    } else if (preset.scale > 0.75) {
      preset.scale = Math.max(0.75, preset.scale - 0.15);
      applyScale();
      report.add("info", `Auto graphics drew fewer pixels (scale ${preset.scale.toFixed(2)})`);
    }
  };
  const watchFrameRate = (dt) => {
    if (settings.graphics !== "auto") return;
    // Ignore pauses (app in the background, menu open) so they don't count as slowness.
    if (document.hidden || anyPanelOpen() || dt > 0.25) {
      monitor.time = 0;
      monitor.frames = 0;
      return;
    }
    if (monitor.warm > 0) {
      monitor.warm -= dt;
      return;
    }
    monitor.time += dt;
    monitor.frames++;
    if (monitor.time >= 5) {
      const fps = monitor.frames / monitor.time;
      monitor.time = 0;
      monitor.frames = 0;
      // Two slow stretches in a row (10 s) before acting, so a one-off hitch
      // (e.g. loading new scenery) doesn't lower the graphics.
      monitor.slow = fps < 48 ? monitor.slow + 1 : 0;
      if (monitor.slow >= 2) {
        monitor.slow = 0;
        stepDown();
        monitor.warm = 3;
      }
    }
  };

  let homeDusk = -1;
  const launchBtn = $("btn-launch");
  let shownCharge = 0;

  // ---------- Per-frame game logic ----------
  let country = null;
  let splashing = false;
  let lastImpact = 0;
  let saveTimer = 20;
  let landmarkTimer = 0;
  // A car you touch stops (and stays stopped while you're against it); one
  // you hit hard waits a little longer before it drives on.
  vehicle.onBump = (o, speed) => {
    if (o.moving) o.stopTimer = Math.max(o.stopTimer ?? 0, speed > 6 ? 5 : 2.5);
  };

  let hornTimer = 0;
  // Your car keeps to the speed limit (as the speedo's sign shows it, so in
  // mph too), slowing in good time for a lower one ahead: as fast as it
  // could still get down to it, braking gently, looking 150 m along the way
  // you're facing. Free on a drag strip (no limit there), in a race (the
  // caller), and on the run up to a speed trap.
  const LIMIT_LOOK = 150;
  const LIMIT_EASE = 2.5; // m/s², slowing for a lower limit ahead
  const TRAP_RUN = 400; // metres round a speed trap where you're free, to see how fast you can go
  const limitMs = (x, z) => {
    let kmh = speedLimitAt(x, z);
    if (!Number.isFinite(kmh)) return Infinity;
    if (settings.units === "mph") kmh = Math.min(kmh, (Math.round((kmh * 0.621371) / 5) * 5) / 0.621371);
    return kmh / 3.6 - 0.1; // (a hair under, so the speedo never rounds up past it)
  };
  let capRoad = null; // the road you're on, for looking ahead along it
  const speedCapAt = () => {
    const { x, z } = vehicle;
    const here = limitMs(x, z);
    if (!Number.isFinite(here)) return Infinity; // (on a drag strip, run-off and all)
    const fx = Math.sin(vehicle.heading);
    const fz = Math.cos(vehicle.heading);
    let cap = here;
    // By a speed trap you're free, but only where the limit is the open
    // road's (never in a town or through road works), and no faster than
    // you can slow back down to it by the time you're out of the trap's
    // circle, the way you're going.
    if (speedLimitAt(x, z) >= 140) {
      for (const t of traps) {
        const rx = x - t.x;
        const rz = z - t.z;
        const c = rx * rx + rz * rz - TRAP_RUN * TRAP_RUN;
        if (c >= 0) continue;
        const b = rx * fx + rz * fz;
        const out = -b + Math.sqrt(b * b - c);
        cap = Math.max(cap, Math.sqrt(here * here + 2 * LIMIT_EASE * out));
      }
    }
    // A lower limit ahead (looking as far as it takes to slow down for it):
    // along the road you're on, round its bends, the way you're facing (off
    // a road, or past its end, straight on).
    const look = Math.max(LIMIT_LOOK, (vehicle.speed * vehicle.speed) / (2 * LIMIT_EASE) + 30);
    if (!capRoad || Math.hypot(x - capRoad.x, z - capRoad.z) > 8) {
      const nr = world.network.nearest(x, z, vehicle.y);
      capRoad = { x, z, road: nr && nr.dist < halfWidthAt(nr.road, nr.index) + 3 ? nr.road : null, index: nr?.index ?? 0 };
    }
    const rd = capRoad.road;
    let at = null;
    if (rd) {
      // (The sample nearest you, near where it was.)
      let k = capRoad.index;
      for (let step = 0; step < 40; step++) {
        const here2 = (rd.points[k][0] - x) ** 2 + (rd.points[k][1] - z) ** 2;
        const up = k + 1 < rd.count ? (rd.points[k + 1][0] - x) ** 2 + (rd.points[k + 1][1] - z) ** 2 : Infinity;
        const down = k > 0 ? (rd.points[k - 1][0] - x) ** 2 + (rd.points[k - 1][1] - z) ** 2 : Infinity;
        if (up < here2) k++;
        else if (down < here2) k--;
        else break;
      }
      capRoad.index = k;
      const dir = rd.tangents[k][0] * fx + rd.tangents[k][1] * fz >= 0 ? 1 : -1;
      at = (d) => {
        let i = k + Math.round((dir * d) / ROAD_SAMPLE_STEP);
        if (rd.closed) i = ((i % rd.count) + rd.count) % rd.count;
        else if (i < 0 || i >= rd.count) return null;
        return rd.points[i];
      };
    }
    for (let d = 15; d <= look; d += 15) {
      const p = at?.(d);
      const ahead = p ? limitMs(p[0], p[1]) : limitMs(x + fx * d, z + fz * d);
      // (Down to it a little before it: the brakes take a moment to catch up.)
      if (ahead < here) cap = Math.min(cap, Math.sqrt(ahead * ahead + 2 * LIMIT_EASE * Math.max(0, d - vehicle.speed * 0.5)));
    }
    return cap;
  };
  const tick = (realDt) => {
    // (A moment of slow motion as you cross a finish line: finishShow.js.)
    const dt = realDt * finishShow.timeScale;
    input.update();
    // Out of fuel (or being filled up by the road service): the engine gives
    // nothing, and the self-driving gives up.
    vehicle.engineOff = fuel.empty || rescue.holding || volcanoRescue.holding;
    if (fuel.empty && autodriver.active) {
      autodriver.stop();
      $("auto-chip").hidden = true;
    }
    // Horn: people ahead step aside and the car in front pulls over (again
    // every so often while it's held).
    const hooting = mode === "drive" && input.horn;
    hornTimer = hooting ? hornTimer - dt : 0;
    if (hooting && hornTimer <= 0) {
      hornTimer = 1.2;
      people.honk(vehicle.x, vehicle.z, Math.sin(vehicle.heading), Math.cos(vehicle.heading));
      traffic.honk(vehicle.x, vehicle.z, vehicle.heading);
    }
    audio.setHorn(hooting);
    chase.lookBack = mode === "drive" && input.lookBack;
    const dynamicCars = traffic.colliders();
    vehicle.traffic = hideSeek.ghost ? [] : traffic.cars; // (bumped into as boxes, where they are now: car/boxes.js)
    let controls = IDLE;
    if (mode === "drive") {
      controls = input;
      const racing = race.active ? race : street.active ? street : hideSeek.active ? hideSeek : null;
      if (racing) controls = racing.controls(input);
      else if (autodriver.active) {
        controls = autodriver.drive(vehicle, traffic, dt);
        if (autodriver.arrived) {
          $("auto-chip").hidden = true;
          toast(`You've arrived at ${guide?.name ?? "your destination"}`);
          guide = null;
        }
      }
      if (volcanoRescue.holding) controls = IDLE;
      vehicle.dynamic = hideSeek.ghost ? [...people.colliders(), ...farmLife.colliders()] : [...dynamicCars, ...people.colliders(), ...farmLife.colliders()];
      vehicle.speedCap = racing ? Infinity : speedCapAt();
      vehicle.update(dt, controls);
    } else if (mode === "fly") {
      fly(dt);
    } else if (mode === "fuel") {
      vehicle.dynamic = dynamicCars;
      vehicle.update(dt, IDLE);
      refuel.update(dt);
    } else {
      vehicle.dynamic = dynamicCars;
      vehicle.update(dt, IDLE);
      const fx = Math.sin(vehicle.heading);
      const fz = Math.cos(vehicle.heading);
      const own = vehicle.hitOffsets.map((o) => ({ x: vehicle.x + fx * o, z: vehicle.z + fz * o, r: vehicle.hitRadius + 0.2 }));
      if (homeParts.inside.on) {
        // Indoors at home: the stick walks you about the room.
        homeParts.inside.update(dt, input.stick.x, input.stick.y);
        nearbyCar = null;
      } else if (shops.on) {
        // In a shop: the same.
        shops.update(dt, input.stick.x, input.stick.y);
        nearbyCar = null;
      } else if (londonEye.ride) {
        // Riding the London Eye: the stick looks around; once round, you're let off.
        eyeYaw += input.stick.x * 1.6 * dt;
        eyePitch = Math.max(-1.1, Math.min(0.5, eyePitch - input.stick.y * 1.1 * dt));
        nearbyCar = null;
        if (londonEye.rideDone) {
          leaveEye();
          toast("Thanks for riding the London Eye");
        }
      } else if (homeParts.pool.swimming) {
        // In the pool at home: wading and swimming (home.js).
        const p = people.player;
        if (homeParts.pool.swim(dt, input.stick.x, input.stick.y, chase.yaw, p) === "out") p.y = world.surfaceHeight(p.x, p.z, p.y + 1);
        nearbyCar = null;
      } else {
        const still = volcanoRescue.holding;
        people.movePlayer(dt, still ? 0 : input.stick.x, still ? 0 : input.stick.y, chase.yaw, colliders, [...dynamicCars, ...own]);
        homeParts.pool.check(people.player);
        // Which car could you get into?
        const p = people.player;
        const t = traffic.nearest(p.x, p.z, 3.6);
        nearbyCar = own.some((c) => Math.hypot(c.x - p.x, c.z - p.z) < c.r + 1.8) ? "own" : t;
      }
    }
    // (Where you drive, for "My drives" on the TVs at home.)
    driveLog.update(dt, vehicle.x, vehicle.z, mode === "drive", vehicle);
    const me = playerPos();
    race.update(dt);
    street.update(dt);
    hideSeek.update(dt);
    lessons.update(dt);
    driveScore.update(dt, mode === "drive");
    // (After the races, which move their cars, and before the traffic draws them.)
    finishShow.update(realDt);
    speedTraps.update(dt);
    rescue.update(dt);
    volcanoRescue.update(dt, playerPos());
    photos.update(dt);
    // Brake lights: the brake pedal, or Reverse or Gas stopping the car
    // rolling the other way (whoever is driving: you or the self-driving).
    const fwd = vehicle.forwardSpeed;
    const braking = mode === "drive" && (controls.brake > 0 || (controls.reverse > 0 && fwd > 0.8) || (controls.throttle > 0 && fwd < -0.8));
    carFx.begin();
    traffic.update(dt, mode === "foot" ? people.player : vehicle, chase.camera);
    plates.update(chase.camera);
    beacons.update(dt, daynight.night, chase.camera);
    // (A car that has just driven into you backs off to where it was: it never pushes you along.)
    if (mode !== "foot" && mode !== "fly") traffic.keepOff(vehicle);
    flights.traffic(dt, me.x, me.z);
    volcanoes.update(dt, me.x, me.z, me.y, mode === "fly" || fading || race.state !== "idle" || street.state !== "idle" || hideSeek.active || homeParts.inside.on || !!shops.on || volcanoRescue.active);
    chase.shake = Math.max(chase.shake, volcanoes.shake * 0.75);
    audio.setRumble(volcanoes.noise);
    rotation.update(dt, chase.camera.globalPosition.x, chase.camera.globalPosition.z);
    roadworks.update(dt, vehicle, mode === "drive");
    carFx.add(car.root.computeWorldMatrix(true), playerFx, braking, car.body.computeWorldMatrix(true));
    carFx.end(daynight.night);
    tyres.update(dt, vehicle, 1 - 0.8 * daynight.night, weatherFx.x, mode === "drive");
    // The Launch button fills as the revs build, and goes green when ready.
    const charge = mode === "drive" && vehicle.launchHold ? vehicle.launchCharge : 0;
    if (charge !== shownCharge) {
      shownCharge = charge;
      launchBtn.style.setProperty("--charge", charge.toFixed(2));
      launchBtn.classList.toggle("ready", charge >= 1);
    }
    const fuelWarning = fuel.update(dt, vehicle, mode === "drive");
    if (fuelWarning) toast(fuelWarning);
    // Just run out: remembered at once (so a reload keeps you empty), and any race is over.
    if (fuel.empty !== wasEmpty) {
      wasEmpty = fuel.empty;
      if (wasEmpty) {
        endRaces();
        settings.fuel = 0;
        saveSettings(settings);
      }
    }
    people.update(dt, mode === "drive" ? vehicle : null);
    people.draw();
    weather.update(dt, chase.camera, vehicle);
    seasons.update(dt, chase.camera, 1 - 0.85 * daynight.night, !weather.indoors);
    rainbow.update(dt, weather, daynight.night, sky.light.direction);
    lights.update(dt);
    flags.update(dt);
    updateWind(dt);
    farmLife.update(dt, me, vehicle);
    zooLife.update(dt, me);
    events.update(dt, {
      me,
      vehicle: mode === "drive" ? vehicle : null,
      cam: chase.camera.globalPosition,
      night: daynight.night,
      dry: weather.target.rain === 0 && weather.target.id !== "fog",
      out: !weather.indoors && !shops.on,
      flying: mode === "fly",
    });
    fields.update(chase.camera.position, vehicle, { halfWidth: car.geometry.halfWidth, length: vehicle.length });
    if (mode === "drive" && lights.ranRed(vehicle.x, vehicle.z, vehicle.vx, vehicle.vz)) {
      if (lessons.active) lessons.ranRed();
      else {
        toast("You went through a red light!");
        driveScore.ranRed();
      }
    }
    daynight.update(dt);
    // (From the sky you see much further.)
    if (mode === "fly") scene.fogDensity *= 0.5;
    damage.update(dt, vehicle, daynight.night);
    nightLights.update(daynight.night, braking, me, traffic.cars);
    roadSigns.update(daynight.night);
    // Your house's windows and lamps come on at dusk.
    const dusk = Math.min(1, Math.max(0, (daynight.night - 0.2) / 0.35));
    if (Math.abs(dusk - homeDusk) > 0.01) {
      homeDusk = dusk;
      homeParts.glass.emissiveColor.set(1.5 * dusk, 1.1 * dusk, 0.55 * dusk);
      homeParts.lamp.emissiveColor.set(2.2 * dusk, 1.8 * dusk, 1.1 * dusk);
      homeParts.inside.setNight(dusk);
      homeParts.setDusk(dusk);
      xmas.setDusk(dusk);
      shops.setDusk(dusk);
    }
    londonEye.update(me.x, me.z);
    elf.update(dt, daynight.night);
    landmarkTimer -= dt;
    if (landmarkTimer <= 0) {
      landmarkTimer = 1;
      landmarkModels.update(me.x, me.z);
      castNear(me.x, me.z);
    }
    // Remember the time of day now and then, so it carries on next time.
    saveTimer -= dt;
    if (saveTimer <= 0) {
      saveTimer = 20;
      settings.hour = schoolHour ?? daynight.hour;
      settings.fuel = fuel.level;
      saveSettings(settings);
    }

    // Crashes and splashes.
    if (vehicle.impact > lastImpact + 0.12) audio.crash(Math.min(1, vehicle.impact));
    lastImpact = vehicle.impact;
    if (vehicle.inWater && !splashing) {
      splashing = true;
      audio.splash();
      toast("Splash! Putting you back on the road");
      setTimeout(() => {
        if (mode === "foot") setMode("drive");
        resetCar();
        splashing = false;
      }, 1300);
    }

    // Which country are we in?
    const isl = world.islandAt(me.x, me.z);
    const name = isl ? isl.def.name : null;
    if (name && name !== country && mode !== "fly") {
      if (country) toast(`Welcome to ${name} — drive on the ${isl.def.drive}`);
      country = name;
    }
    audio.update(dt, { car: vehicle, onFoot: mode === "foot", inCabin: mode === "drive" && chase.modeName === "Driver", engineOff: vehicle.engineOff || mode === "fly" });
    {
      // The passing car nearest you, heard from the camera.
      const cam = chase.camera;
      const f = cam.getForwardRay(1).direction;
      const fl = Math.hypot(f.x, f.z) || 1;
      listener.x = cam.globalPosition.x;
      listener.z = cam.globalPosition.z;
      listener.rx = f.z / fl;
      listener.rz = -f.x / fl;
      audio.updatePassing(dt, traffic.cars, listener, mode === "drive" && chase.modeName === "Driver", soundOfCar);
    }

    // Keep the guide line's progress marker moving.
    if (guide) {
      if (autodriver.active) guide.progress = autodriver.progress;
      else {
        const pts = guide.route.points;
        let best = guide.progress;
        let bestD = Infinity;
        for (let i = guide.progress; i < Math.min(pts.length, guide.progress + 60); i++) {
          const d = (pts[i].x - me.x) ** 2 + (pts[i].z - me.z) ** 2;
          if (d < bestD) {
            bestD = d;
            best = i;
          }
        }
        guide.progress = best;
        // Well off the way: another way from here.
        guide.off = !guide.race && mode === "drive" && bestD > 55 * 55 ? (guide.off ?? 0) + dt : 0;
        if (guide.off > 1.5) {
          guide.off = -6; // (not again straight away)
          const fresh = navigator.route(me.x, me.z, guide.x, guide.z, me.y);
          if (fresh) {
            guide.route = fresh;
            guide.progress = 0;
            if (settings.sound) speak("Finding another way.");
          }
        }
        // (A street race says when you're over the line itself.)
        if (!guide.race && Math.hypot(guide.x - me.x, guide.z - me.z) < 15) {
          toast(`You've arrived at ${guide.name}`);
          guide = null;
        }
      }
    }
  };

  // ---------- The Christmas elf ----------
  // (December only: world/elf.js.)
  let elfTimer = 0;
  elfPortrait($("elf-face"));
  $("elf-card").addEventListener("click", () => ($("elf-card").hidden = true));
  elf = new ChristmasElf({
    scene,
    world,
    home,
    inside: homeParts.inside,
    colliders,
    audio,
    hooks: {
      player: playerPos,
      driving: () => mode !== "foot",
      car: () => car,
      camera: chase.camera,
      shadow: (m, on) => (on ? csm.addShadowCaster(m, false) : csm.removeShadowCaster(m, false)),
      note: (title, text) => {
        $("elf-title").textContent = title;
        $("elf-text").textContent = text;
        $("elf-card").hidden = false;
        clearTimeout(elfTimer);
        elfTimer = setTimeout(() => ($("elf-card").hidden = true), 9000);
      },
      // (Christmas Day: a gold car on the drive, unless you're already in it.)
      parkGold: (x, z) => {
        if (carEntry === GOLD) return null;
        const g = traffic.addParked(x, z, home.park.heading, GOLD.paint.colour, "gt");
        g.gold = g.unseen = true;
        // (The whole car, not the traffic's light copy of it.)
        loadEntry(GOLD).then(
          (shell) => {
            if (!traffic.cars.includes(g)) return shell.root.dispose(false, true);
            applyPaint(shell, GOLD.paint);
            shell.root.position.set(g.x, g.y, g.z);
            shell.root.rotation.y = g.yaw;
            for (const m of shell.shadowMeshes) csm.addShadowCaster(m, false);
            g.shell = shell;
          },
          () => (g.unseen = false),
        );
        return g;
      },
      goldThere: (g) => traffic.cars.includes(g) && (!g.unseen || !!g.shell),
      // (You've got in, or Christmas is over.)
      takeGold: (g) => {
        traffic.remove(g);
        if (!g.shell) return;
        for (const m of g.shell.shadowMeshes) csm.removeShadowCaster(m, false);
        g.shell.root.dispose(false, true);
        for (const m of g.shell.materials) m.dispose(false, true);
        g.shell = null;
      },
      goldGone: (g) => !traffic.cars.includes(g),
      newDay: () => keepGold(),
    },
  });
  // The gold car is yours from Christmas Day, if you've had the elf to stay.
  const keepGold = () => {
    const now = new Date();
    if (elf.day) settings.elfYear = now.getFullYear();
    if (settings.elfYear && now >= new Date(settings.elfYear, 11, 25)) settings.goldCar = true;
    if (elf.day || settings.goldCar) saveSettings(settings);
  };
  keepGold();

  // ---------- Go ----------
  setProgress(0.92, "Warming up…");
  await scene.whenReadyAsync();
  releaseShapes(scene);
  releasePictures(scene);
  // Never on to a black picture: if the drawing has been taken away, the loading
  // screen stays, and the game starts again or says why not (memory.js).
  if (drawingGone() || engine._gl.isContextLost()) return drawingLost();
  setProgress(1, "Ready");
  $("loading").hidden = true;
  $("hud").hidden = false;
  elf.welcome();
  // The teacher's and the sat nav's voice (voice.js): fetched once you can drive.
  setTimeout(() => loadVoice(audio), 4000);
  // People download in the background once you can drive.
  people
    .load()
    .then(() => {
      for (const m of people.meshList) csm.addShadowCaster(m, false);
    })
    .catch((err) => console.warn("People did not load", err));
  country = world.islandAt(vehicle.x, vehicle.z)?.def.name ?? null;

  // The camera for what you're doing. The cockpit kit shows only while you
  // drive in the Driver view: not on foot or at the pump, whatever the camera
  // button last picked.
  let cockpitHud = false;
  const eyeTarget = chase.camera.position.clone();
  const moveCamera = (dt) => {
    if (photo.active) photo.update(dt);
    else if (finishShow.filming) finishShow.film(dt);
    else if (volcanoRescue.filming) {
      volcanoRescue.film(chase.camera);
      chase._first = true;
    } else if (mode === "drive") chase.update(dt, vehicle);
    else if (mode === "fuel") refuel.camera(chase.camera);
    else if (mode === "fly") flights.camera(chase.camera);
    else if (homeParts.inside.on || shops.on) {
      // Through your own eyes, indoors (at home, or in a shop).
      const cam = chase.camera;
      const { eye, ahead } = (shops.on ? shops : homeParts.inside).view();
      cam.minZ = 0.05;
      cam.fov = 1.15;
      cam.position.set(...eye);
      eyeTarget.set(...ahead);
      cam.setTarget(eyeTarget);
    } else if (londonEye.ride) {
      // From inside your pod.
      const cam = chase.camera;
      const [ex, ey, ez] = londonEye.rideEye();
      cam.minZ = 0.1;
      cam.fov = 1.05;
      cam.position.set(ex, ey, ez);
      const c = Math.cos(eyePitch);
      eyeTarget.set(ex + Math.sin(eyeYaw) * c, ey + Math.sin(eyePitch), ez + Math.cos(eyeYaw) * c);
      cam.setTarget(eyeTarget);
    } else chase.followPerson(dt, people.player);
    // (Hidden while you look behind, as the head turns away from it.)
    const inSeat = mode === "drive" && chase.inDriverSeat && !finishShow.filming && !volcanoRescue.filming;
    cabin.setShown(inSeat && !chase.lookingBack && !photo.active);
    indicators.update(dt, vehicle.steerInput, mode === "drive" && !finishShow.filming);
    routeArrows.update(mode === "drive" ? guide : null);
    if (cabin.shown) cabin.update(dt);
    // With the cockpit's own dials in view, the speed panel and the Get out
    // button move up out of their way (and stay there while you look behind).
    const kit = inSeat && !!car.cockpit;
    if (kit !== cockpitHud) {
      cockpitHud = kit;
      $("hud").classList.toggle("hud-cockpit", cockpitHud);
    }
    // The rear camera and sensors, while you reverse (not in a menu or a photo).
    parking.update(dt, {
      reversing: (input.reverse > 0 && !autodriver.active) || vehicle.forwardSpeed < -0.4,
      allowed: mode === "drive" && !anyPanelOpen() && !finishShow.filming,
      dynamic: vehicle.dynamic ?? [],
    });
    edgeBlur?.update(mode === "drive" && !finishShow.filming ? vehicle.speed : 0);
  };

  const picture = new PictureCheck({
    engine,
    scene,
    camera: chase.camera,
    mendSkies: () => daynight.mendSkies(),
    rebuild: () => {
      engine.wipeCaches(true);
      engine.resize(true);
      // (Off first: it has to come last.)
      edgeBlur?.dispose();
      edgeBlur = null;
      preset.msaa = 1; // (the edge smoothing takes the most memory)
      pipeline.samples = 1;
      pipeline._buildPipeline();
    },
    resetCamera: () => {
      chase.camera.position.set(vehicle.x, vehicle.y + 3, vehicle.z - 6);
      chase._first = true;
    },
  });

  let fpsTimer = 0;
  let shownSpeed = -1;
  let shownLimit = -1;
  let shownFuel = -1;
  let shownElectric = null;
  let shownOver = false;
  engine.runRenderLoop(() => {
    const dt = Math.min(engine.getDeltaTime() / 1000, 0.1);
    const paused = anyPanelOpen();
    audio.setPaused(paused);
    if (!paused) tick(dt);
    moveCamera(dt);

    const me = playerPos();
    const heading = mode === "drive" || mode === "fly" ? vehicle.heading : chase.yaw;
    minimap.draw(dt, me.x, me.z, heading, guide?.route ?? null, guide?.progress ?? 0, guide);
    // (In a street race or hide and seek the little map is enough.)
    const nav = navGuide.update(guide, vehicle.speed, mode === "drive" && !paused && !guide?.race && !autodriver.active);
    navPanel.update(dt, street.active || hideSeek.active || mode === "fly" ? null : nav, { at: { x: me.x, z: me.z, heading }, guide, night: daynight.night, speed: vehicle.speed });

    const speed = Math.round(Math.abs(vehicle.forwardSpeed) * (settings.units === "mph" ? 2.23694 : 3.6));
    if (speed !== shownSpeed) {
      shownSpeed = speed;
      $("speed").textContent = speed;
    }
    // Speed limit sign, in the same units as the speed; the speed turns red when over.
    const limitKmh = speedLimitAt(vehicle.x, vehicle.z);
    speedSigns.setUnits(settings.units); // (the signs by the road too)
    motorwayKit.update(settings.units, weather.now);
    const limit = settings.units === "mph" ? Math.round((limitKmh * 0.621371) / 5) * 5 : limitKmh;
    if (limit !== shownLimit) {
      shownLimit = limit;
      // (No limit on a drag strip: the sign shows a dash.)
      $("limit-num").textContent = Number.isFinite(limit) ? limit : "–";
    }
    const over = speed > limit;
    if (over !== shownOver) {
      shownOver = over;
      $("speedo").classList.toggle("over", over);
    }
    // Fuel gauge, and the Fill up button when you're stopped at a pump.
    const fuelPct = Math.round(fuel.level * 100);
    if (fuelPct !== shownFuel || fuel.electric !== shownElectric) {
      shownFuel = fuelPct;
      shownElectric = fuel.electric;
      $("fuel-fill").style.width = `${fuelPct}%`;
      $("fuel-pct").textContent = `${fuelPct}%`;
      const gauge = $("fuel");
      gauge.classList.toggle("electric", fuel.electric);
      gauge.classList.toggle("low", fuel.level <= 0.2);
      gauge.classList.toggle("empty", fuel.level <= NEARLY_EMPTY);
    }
    if (mode === "fuel") $("fuel-text").textContent = refuel.status;
    const fuelBtn = $("btn-fuel");
    fuelBtn.hidden = !(mode === "drive" && vehicle.speed < 0.8 && !autodriver.active && !race.active && !street.active && !hideSeek.active && !lessons.active && pumpSpotAt(stations, vehicle));
    if (!fuelBtn.hidden) fuelBtn.textContent = fuel.electric ? "Charge" : "Fill up";
    // Out of fuel: the Call for help card (not at a pump, where Fill up shows instead).
    volcanoRescue.hud();
    rescue.hud(fuel.empty && mode !== "fuel" && fuelBtn.hidden && !volcanoRescue.holding);
    // At your front door: Go inside; indoors by the door: Go outside.
    const houseBtn = $("btn-house");
    // (By a shop's door in town: Go into the shop.)
    const shopHere = mode === "foot" && !londonEye.ride && !homeParts.inside.on && !shops.on && !homeParts.pool.swimming ? shops.near(people.player.x, people.player.z) : null;
    houseBtn.hidden = !(shopHere || (mode === "foot" && !londonEye.ride && !homeParts.inside.on && !shops.on && homeParts.nearDoor(people.player.x, people.player.z)));
    const houseLabel = shopHere ? `Go into ${shopHere.name}` : "Go inside";
    if (houseBtn.textContent !== houseLabel) houseBtn.textContent = houseLabel;
    houseHud();
    // At home on the drive, stopped: Open garage.
    $("btn-home").hidden = !(mode === "drive" && vehicle.speed < 0.8 && !autodriver.active && !race.active && !street.active && !hideSeek.active && !lessons.active && atHome(home, vehicle.x, vehicle.z));
    // Stopped at an airport: Fly somewhere.
    $("btn-fly").hidden = !(mode === "drive" && vehicle.speed < 0.8 && !autodriver.active && !race.active && !street.active && !hideSeek.active && !lessons.active && !fading && flights.at(vehicle.x, vehicle.z));
    // The London Eye: Ride (on foot by its platform) / Get off (aboard).
    const rideBtn = $("btn-ride");
    const canRide = mode === "foot" && (!!londonEye.ride || londonEye.canBoard(people.player.x, people.player.z));
    rideBtn.hidden = !canRide;
    if (canRide) rideBtn.textContent = londonEye.ride ? `Get off · ${Math.round(londonEye.rideShare * 100)}%` : "Ride the London Eye";
    // Get out (when stopped) / Get in (next to a car).
    const action = $("btn-action");
    if (mode === "fuel" || mode === "fly") action.hidden = true;
    else if (mode === "drive") {
      action.hidden = vehicle.speed > 2 || autodriver.active;
      action.textContent = "Get out";
    } else {
      action.hidden = !nearbyCar;
      action.textContent = nearbyCar === "own" ? "Get in" : "Get in this car";
    }
    fpsTimer += dt;
    if (fpsTimer > 0.5) {
      fpsTimer = 0;
      $("fps").textContent = `${daynight.clock} · ${Math.round(engine.getFps())} fps · ${levelName(level)}`;
    }
    watchFrameRate(dt);
    scene.render();
    picture.afterFrame();
  });
  if (lastStartFailed()) {
    toast("Started with lighter graphics");
    report.add("info", `The last start went wrong (${lastStartFailed() === "memory" ? "the graphics dropped out" : "it just stopped"}): lighter graphics`);
  }
  startedWell();
  report.add("info", `Started · graphics ${settings.graphics === "auto" ? `Auto, ${level}` : level}${LITE ? ", lite" : ""}`);

  if (import.meta.env.DEV) {
    // Test hooks: run the game forward by hand (used when the tab is hidden).
    const step = (frames, dt = 1 / 60) => {
      for (let i = 0; i < frames; i++) {
        if (!photo.active) tick(dt); // (paused, as in the render loop)
        moveCamera(dt);
      }
      scene.render();
    };
    const placeOn = (roadIndex, i) => {
      const r = world.network.roads[roadIndex];
      const [x, z] = r.points[i];
      const [tx, tz] = r.tangents[i];
      vehicle.place(x, z, Math.atan2(tx, tz));
      chase._first = true;
    };
    window.__game = { hideSeek, minimap, voiceMisses, voiceState, speak, events, driveScore, shops, __enter: enterShop, __leave: leaveShop, services, motorwayKit, zoos, zooLife, engine, picture, beacons, volcanoRescue, bigShops, trafficKind, dropKind, scene, world, colliders, carParks, runningTracks, airports, volcanoes, planes, flights, flyTo, land, speedSigns, roadSigns, plates, vehicle, chase, sky, csm, pipeline, nature, fields, farmLife, cover, wild, input, step, placeOn, traffic, people, weather, seasons, rainbow, audio, navigator, autodriver, daynight, nightLights, damage, lights, stations, fuel, refuel, landmarkModels, londonEye, parking, flags, setMode, get mode() { return mode; }, pickDestination, race, strips, dragParts, traps, townCameras, speedTraps, trapParts, rescue, photos, album, street, streetRaces, lessons, navGuide, navView, navPanel, get guide() { return guide; }, set guide(v) { guide = v; }, show: finishShow, gateParts, settings, GARAGE, swapCar, cabin, indicators, routeArrows, photo, get car() { return car; }, carFx, tyres, roadworks, rotation, home, xmas, candyCanes, elf, shops, enterShop, leaveShop, houseAct, replay, driveLog, get edgeBlur() { return edgeBlur; } };
  }
}

start().catch((err) => {
  console.error(err);
  if (drawingGone()) return; // (it is starting again, or has said why not: memory.js)
  startFailed();
  setProgress(1, `Something went wrong loading the game. Close it and open it again: it will start with lighter graphics. (${String(err?.message ?? err).slice(0, 120)})`);
});
