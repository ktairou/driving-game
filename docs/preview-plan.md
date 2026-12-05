# Plan: side-by-side previews of lighter ways to draw the game

Status (2026-12-05): eight previews built in `previews/` (A, B, E, F in
Babylon.js; C and G in three.js 0.187.0; D and H in PlayCanvas 2.24.3),
measured on the PC, not yet uploaded or run on the iPad. Built separately by
`vite.previews.config.js` into `dist/previews/` (npm run build runs both).
G and H were added at the owner's request: look A's full recipe in the other
two engines, so all three engines are compared "full realistic" too.
Written 2026-12-05 for whoever builds it next.

## What the owner asked for

> "show me here previews of different engines from ones that can look
> realistic but super light weight for browser. I want preview of ideas and
> from that preview I can select what I prefer. Give me previews and let me
> know what their performance would be and I'll decide."

So: a set of small, playable previews of the same scene, each drawn a
different way, each showing its own speed on screen, so the owner can open
them on the iPad, compare look and smoothness, and pick one. No change to the
real game until the owner has picked.

## Why this is the question (what is known so far)

- The game is Babylon.js 9.33.1 + Vite, plain JS, played as a Home Screen web
  app on a 2025 iPad. The owner finds it laggy; native iPad driving games feel
  much smoother.
- Measured on the owner's PC at the iPad's pixel count (1652 x 1148), Medium:
  8 to 12 ms a frame after the shadow fix (commit a6d110e), 12 to 19 ms before.
  The time is mostly CPU (draw calls, the shadow pass), not pixel fill.
- **Nobody has measured on the iPad itself.** The owner has not yet reported
  the fps figure shown top left in the game. Every number so far is from the
  PC. This is the biggest gap, and the previews exist partly to close it.
- An honest expectation to state to the owner, not to hide: swapping engine
  alone (Babylon to three.js, say) is unlikely to change speed much. Both are
  thin layers over the same WebGL. What changes speed is *how much is drawn
  and how*: shadows, material type, draw calls, triangle counts, post effects.
  The previews should let the owner see that for themselves rather than take
  it on trust.

## The previews

One shared test scene, drawn six ways. Same camera path, same objects, same
screen size, so the only thing that differs is the way of drawing.

| id | Name shown to the owner | Engine | How it is drawn |
|----|-------------------------|--------|-----------------|
| A  | The game today          | Babylon.js | PBR materials with colour + normal + ARM textures, 2 shadow cascades, MSAA 4, bloom. The baseline. |
| B  | Realistic, light        | Babylon.js | Same models. No real-time shadow cascades: soft blob shadows under cars, shading baked into vertex colours for buildings and ground. Colour texture only (no normal/ARM maps). No bloom. Static meshes merged per material and frozen. |
| C  | Realistic, light (three.js) | three.js | As B, in three.js, as near the same recipe as the engine allows. Exists to answer "is three.js faster?" with a fair test. |
| D  | Realistic, light (PlayCanvas) | PlayCanvas engine | As B, in the PlayCanvas engine (the open-source engine only, not its online editor). A third engine known for mobile web. |
| E  | Low-poly                | whichever of B/C/D was fastest | Flat-shaded simple shapes, plain colours, no textures at all, one cheap shadow or blob shadows. Real proportions, stylised surface. |
| F  | Cartoon                 | same as E  | Toon shading (2 or 3 bands of light), bold flat colours, optional dark outline on the player's car only. |
| G  | Full realistic (three.js) | three.js | As A: colour + normal + ARM, 2 shadow cascades (CSM add-on), MSAA 4, bloom, ACES, grading; street unmerged. |
| H  | Full realistic (PlayCanvas) | PlayCanvas | As A, with the engine's own cascades and CameraFrame. Contrast left at 1: PlayCanvas grades before tone mapping, where 1.12 blackens shadows. |

Notes for the builder:

- Engines deliberately left out, and why (tell the owner if they ask):
  Unity and Godot web exports. They ship a large runtime (tens of MB) and
  start slowly in a browser, which is the opposite of "super light weight".
- Before using three.js or PlayCanvas, read their current official docs for
  the install, the glTF/KTX2 loaders and instancing. Do not write their APIs
  from memory. Pin exact versions.
- Installing new packages is a download. Ask the owner first, naming each
  package, its source (npm) and rough size.
- If time is short, build A, B, E and F first (all in Babylon, no new
  packages). C and D are the "is another engine faster?" pair and can follow.

## The shared test scene

Small enough to build once and port, big enough to be honest about load.
Reuse the game's own assets so the comparison is about drawing, not content.

- About 400 m of two-lane road with a junction, pavements, road markings.
- 12 to 16 buildings along one side (reuse town facade pieces or simple
  textured boxes at the same triangle count as the game's).
- About 60 trees and some roadside lamps.
- The player's car: one real car from `public/assets/vehicles` (for example
  the VW Golf) at its full detail.
- 20 traffic cars drawn as instances of 4 kinds, using the `_lod.glb` copies.
- Sky, a sun, distance fog.
- A camera that follows the player's car on a fixed 30 second loop down the
  road and round the junction. No input needed, so every run is identical.
  Add a "Drive it yourself" toggle (touch steering and gas) only if cheap.

Keep the scene description in one data file (positions, which model where)
that every preview reads, so all six draw exactly the same things.

## What each preview shows on screen

A small panel, top left, plain text, updated twice a second:

- Frames per second (average over the last 2 s) and the worst frame in that time.
- Frame time in ms.
- Draw calls and triangles per frame.
- Download size of that preview (JS + assets), measured at build time.
- Graphics memory estimate (texture MB), where the engine can report it.

And two controls:

- "More traffic": 20 / 60 / 120 cars, to show how each style copes as it
  gets busier.
- "Run test": plays the 30 s loop once and then shows a result card
  (average fps, worst frame, the slowest 1% of frames). The result is also
  written to the on-screen panel so the owner can read it out or screenshot it.

## The gallery page

`previews/index.html`: one card per preview with its name, one line saying
what is different about it, a screenshot, and (once run on this device) the
last test result saved in localStorage. A table at the bottom ranks the ones
that have been run on this device by average fps. Plain, big tap targets, no
coloured stripe down any card edge (owner's design rule).

## Where it lives and how the owner sees it

- Folder `previews/` in the repo, built by Vite as extra entry points (or a
  second small Vite config), separate from the game's `index.html`. The game
  itself must not change at all.
- The owner must open them **on the iPad**, since that is the device that
  matters. That means they need to be uploaded with the site (GitHub Pages,
  `.../driving-game/previews/`). Uploading needs the owner's clear yes for
  that push, like every other push. Until then, show screenshots and the PC
  numbers in chat.
- Stamp asset URLs with the build id, as `src/car/carModel.js` does, so the
  iPad does not serve an old copy (this bit the owner on 2026-12-03).

## How to report performance to the owner

Be straight about what is measured and what is a guess.

1. Before the owner has run anything: give PC numbers for each preview,
   measured the same way as before (headless Chrome at 1652 x 1148 through
   the scratchpad `gpu-run.mjs` lock, one game test at a time, median frame
   ms). Label them "on your PC".
2. Say plainly that iPad numbers can differ, and ask the owner to tap
   "Run test" on each card on the iPad and send a screenshot of the gallery
   table. Those are the numbers to decide on.
3. Expected order, to be confirmed by the test, not promised: A slowest;
   B, C and D close to each other and clearly faster than A; E and F fastest.
   If C or D beats B by a real margin on the iPad, that is the evidence for
   changing engine; if not, say so.

## What "done" looks like

- Six previews (or A, B, E, F at minimum) load from the gallery with no
  console errors, on the PC and on the iPad.
- Each runs the same 30 s loop and shows its result card.
- A short write-up for the owner: one line per preview on how it looks, its
  PC result, its download size, and what moving the real game to it would
  involve (in "what I can do / what you have to do" form, no time estimates).
- The owner picks one. Only then plan the move of the real game.

## After the owner picks

Not part of this build, but so the builder knows where it leads:

- If B: mostly settings and material changes inside the current game. Routine.
- If E or F: new materials everywhere, simpler models for buildings and
  trees, and the cars re-exported flat-coloured. Big, but can be done area by
  area behind a "style" setting.
- If C or D: a rebuild of the drawing side of the game in another engine.
  The largest job by far; only worth it if the iPad test shows a clear win.

## Also waiting (the owner's list from 2026-12-05, not started)

Hold these until the look is chosen, since several depend on it:

1. People can go into shops.
2. Christmas trees on the main roads.
3. Every screen in the owner's house shows something different.
4. Replay roads you've driven, on the TV at home.
5. Swim in the house's pool.

## Working rules that apply (from the owner's global instructions)

- Say back what you understand, lay out the plan, and wait for "go" before building.
- One change at a time; ask before every push; after a push, say it's pushed and stop.
- Short, plain messages with headed sections; show progress and elapsed time on long work.
- Never estimate build time. Never put a coloured stripe on one edge of a card.
- One headless game test at a time (shared `gpu-run.mjs` lock); keep browser-pane tabs off the game page.
