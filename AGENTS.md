# Clay project

Read `.clay/AGENTS.md` first. Clay rewrites it to match the installed version, so do not edit it.

- Build models, props and parts with `clay/modeling`, not Three.js geometry, hand-written vertices or Blender. Read `.clay/skills/clay-modeling/SKILL.md` before writing one. Load a model file only when the user provides it.
- Before adding or changing any UI, including a HUD, menu or label, read `.clay/skills/clay-ui/SKILL.md`.

Add notes for this project below.

Run `clay run previews/menu.ts` to open the sample preview.

## Skyrail (marble run game)

- Entry: `main.ts` imports `src/world/environment` (sky dome, cloud sea, sun, bloom), `src/world/world` (7 baked track colliders), `src/game/run` (game loop, HUD, features, obstacles, morph, ghost, camera).
- Web PWA (`web/`): Three.js + Rapier WASM + Vite + Cloudflare Workers Static Assets + D1 (`skyrail-db`, `https://marblerun.ansyar.dev`). Includes **Classic / Star Attack / Mirror / Endless** modes, **Elemental Morph**, **Live Ghost Swarm** (`/api/swarm`), leaderboards (`/api/leaderboard`, `/api/runs`, `/api/ghost/:id`), dynamic weather, 5 per-course + Windworks music themes, 4 trails, 13 achievements, touch analog pad + optional tilt steering, haptics, and wake lock.
- Courses: pure track splines live in `src/track/geometry.ts` (imported by the bakes so prop/medal/mood edits do NOT trigger re-bakes). Gameplay metadata, obstacles (`bumpers`, `jumpPads`, `sweepers`, `boostRings`, `iceZones`, `platforms`, `updrafts`, `smashWalls`, `crosswinds`), stars, checkpoints, moods and Platinum/Gold/Silver/Bronze medals live in `src/track/course.ts` (`skyrail`, `sunspire`, `cloudbreak`, `frostpeak`, `lantern`, `stormfront`, `windworks`).
- Controls: W/S + A/D, Space jump (coyote time + input buffer), Q/Shift or 1–3 morph (`Glass` / `Lead` / `Bubble`), R reset to checkpoint, Esc/P pause, M mute, Enter confirm; gamepad supported (`LB`/`RB` morph).
- Models are baked via `models/trackBake.ts` (`models/world.ts`, `models/sunspire.ts`, `models/cloudbreak.ts`, `models/frostpeak.ts`, `models/lantern.ts`, `models/stormfront.ts`, `models/windworks.ts`) and `models/props.ts` (star, chevron, gates, bumper, jumpPad, boostRing, sweeper, smashWall, updraft) -> `assets/models/*.glb`. Distant floating sky spires and ring arches are built with `clay/modeling` at startup in `src/world/landmarks.ts`.
- Baked normals from `s.loft` are valid (do NOT call `computeVertexNormals()` at load). Do not use `s.sweep` for the track; the bake lofts explicit world-oriented frames per point.
- `models/trackBake.ts` bakes in slices (`SLICE_POINTS = 64`) with `await task.wait(0.01)` between uploads; slice boundaries share their boundary ring so there is no gap or step.
- Materials for the baked GLBs are resolved in `src/world/materials.ts` (`applyWorldMaterials`), which must stay a switch over presets: passing function-valued records crashes the Clay compiler in this project.
- `src/world/world.ts` uses an explicit `loadGltfScene` switch because Clay requires string literals inside `assets.gltf(...)`.
- GLB caching in `web/`: `web/vite.config.ts` hashes `../assets/models/*.glb` into `__GLB_VERSIONS__` (`?v=<hash>`), and `web/public/sw.js` prunes old `?v=` entries on cache write so Android storage stays tidy and JS/GLB never skew.
- Rendering notes: sky dome and cloud sea are custom `.glsl` ShaderMaterials in `src/world/`; cloud fbm is analytic (layered sines). `renderer.camera` is assigned explicitly (`src/game/camera.ts`), with chase vertical FOV up to `68°` (including `addFovKick` on turbo rings/boosts/smash walls) and camera shake. A slope-aligned radial contact shadow hugs the raycast hit normal under the marble in both Clay and Web.
- Audio is synthesised asynchronously at runtime in `src/game/audio.ts` (`task.wait` yields for the 2 s setup budget) and `web/src/audio.ts`, with mute toggle, morph/smash SFX, and updraft wind whoosh modulation.
- Obstacle & morph physics (boost pads with `padLatch`, jump pads with `jumpPadLatch`, curb-aligned `±0.33 m` bumpers, tangential swinging sweepers, `updrafts`, `crosswinds`, `Lead`-breakable `smashWalls` with `0.045s` hitstop, kinematic `platforms`, `iceZones`) run deterministically inside `fixedUpdate(dt)`.
- Saves live in Clay `storage` (`%LOCALAPPDATA%\clay\storage\local-project\d--projects-marblerun-*\local_storage.json`): `${courseId}.best.v1`, `${courseId}.ghost.v1` (10 Hz frames + checkpoint splits), and `skyrail.skin.v1`.
- The marble (`src/game/marble.ts` & `web/src/marble.ts`) is a single glossy sphere with a 3D object-space glass swirl shader (`marble.vert.glsl`/`marble.frag.glsl`), 7 color-uniform skins (`Cobalt`, `Ember`, `Jade`, `Opal`, `Obsidian`, `Solar Crown`, `Aurora`), and 3 morph forms (`Glass`, `Lead`, `Bubble`). The ghost (`src/game/ghost.ts` & `web/src/ghost.ts`) uses a matching translucent cyan swirl shader (`ghost.frag.glsl`).
- Clay solids sit on their own base, not their centre (`s.sphere(name, d)` centre is at `+d/2`). Always wrap any visual attached to a physics body inside a pivot `Group` with the child shifted by `-R` (e.g. `s.at(ball, { z: -R })`), never attach directly with `world.attach`.
- Unused starter files (`src/player/*`, `src/ui/health.*`, legacy speed constants) have been removed.
