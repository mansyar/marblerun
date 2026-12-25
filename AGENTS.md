# Clay project

Read `.clay/AGENTS.md` first. Clay rewrites it to match the installed version, so do not edit it.

- Build models, props and parts with `clay/modeling`, not Three.js geometry, hand-written vertices or Blender. Read `.clay/skills/clay-modeling/SKILL.md` before writing one. Load a model file only when the user provides it.
- Before adding or changing any UI, including a HUD, menu or label, read `.clay/skills/clay-ui/SKILL.md`.

Add notes for this project below.

Run `clay run previews/menu.ts` to open the sample preview.

## Skyrail (marble run game)

- Entry: `main.ts` imports `src/world/environment` (sky dome, cloud sea, sun, bloom), `src/world/world` (3 baked track colliders), `src/game/run` (game loop, HUD, features, obstacles, ghost, camera).
- Courses: pure track splines live in `src/track/geometry.ts` (imported by the bakes so prop/medal/mood edits do NOT trigger re-bakes). Gameplay metadata, obstacles (`bumpers`, `jumpPads`, `sweepers`), stars, checkpoints, moods and Platinum/Gold/Silver/Bronze medals live in `src/track/course.ts` (`skyrail`, `sunspire`, `cloudbreak`).
- Controls: W/S + A/D, Space jump (coyote time + input buffer), R reset to checkpoint, Esc/P pause, M mute, Enter confirm; gamepad supported.
- Models are baked via `models/trackBake.ts` (`models/world.ts`, `models/sunspire.ts`, `models/cloudbreak.ts`) and `models/props.ts` (star, chevron, gates, bumper, jumpPad, sweeper) -> `assets/models/*.glb`. Distant floating sky spires and ring arches are built with `clay/modeling` at startup in `src/world/landmarks.ts`.
- Baked normals from `s.loft` are valid (do NOT call `computeVertexNormals()` at load). Do not use `s.sweep` for the track; the bake lofts explicit world-oriented frames per point.
- `models/trackBake.ts` bakes in slices (`SLICE_POINTS = 64`) with `await task.wait(0.01)` between uploads; slice boundaries share their boundary ring so there is no gap or step.
- Materials for the baked GLBs are resolved in `src/world/materials.ts` (`applyWorldMaterials`), which must stay a switch over presets: passing function-valued records crashes the Clay compiler in this project.
- `src/world/world.ts` uses an explicit `loadGltfScene` switch because Clay requires string literals inside `assets.gltf(...)`.
- Rendering notes: sky dome and cloud sea are custom `.glsl` ShaderMaterials in `src/world/`; cloud fbm is analytic (layered sines). `renderer.camera` is assigned explicitly (`src/game/camera.ts`), with chase vertical FOV capped at `61°`.
- Audio is synthesised asynchronously at runtime in `src/game/audio.ts` (`task.wait` yields for the 2 s setup budget), with mute toggle support.
- Obstacle physics (boost pads with `padLatch`, jump pads with `jumpPadLatch`, curb-aligned `±0.33 m` bumpers, tangential swinging sweepers) run deterministically inside `fixedUpdate(dt)`.
- Saves live in Clay `storage` (`%LOCALAPPDATA%\clay\storage\local-project\d--projects-marblerun-*\local_storage.json`): `${courseId}.best.v1`, `${courseId}.ghost.v1` (10 Hz frames + checkpoint splits), and `skyrail.skin.v1`.
- The marble (`src/game/marble.ts`) is a single glossy sphere with a 3D object-space glass swirl shader (`marble.vert.glsl`/`marble.frag.glsl`) and 5 color-uniform skins (`Cobalt`, `Ember`, `Jade`, `Opal`, `Obsidian`). The ghost (`src/game/ghost.ts`) uses a matching translucent cyan swirl shader (`ghost.frag.glsl`).
- Clay solids sit on their own base, not their centre (`s.sphere(name, d)` centre is at `+d/2`). Always wrap any visual attached to a physics body inside a pivot `Group` with the child shifted by `-R` (e.g. `s.at(ball, { z: -R })`), never attach directly with `world.attach`.
- Unused starter files (`src/player/*`, `src/ui/health.*`, legacy speed constants) have been removed.
