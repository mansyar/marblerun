import RAPIER from "@dimforge/rapier3d-compat";
import { GRAVITY } from "../../src/settings";
import { renderer } from "./environment";
import { resizeCamera } from "./camera";
import { preloadAssets } from "./world";
import { setLoadStatus } from "./hud";
import { initGame } from "./game";

window.addEventListener("resize", () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(w, h, false);
  resizeCamera(w, h);
});

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}

async function boot(): Promise<void> {
  try {
    setLoadStatus("Initializing physics...");
    await RAPIER.init();
    const world = new RAPIER.World({ x: 0, y: GRAVITY, z: 0 });
    await preloadAssets(setLoadStatus);
    initGame(world);
  } catch (err) {
    console.error(err);
    setLoadStatus(`Failed to load: ${err instanceof Error ? err.message : String(err)}`);
  }
}

boot();
