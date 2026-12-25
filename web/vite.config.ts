import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const rootDir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  base: "/",
  resolve: {
    alias: {
      three: path.resolve(rootDir, "node_modules/three"),
    },
    dedupe: ["three"],
  },
  server: {
    port: 5173,
    fs: {
      allow: [path.resolve(rootDir, "..")],
    },
  },
  build: {
    outDir: "dist",
    target: "es2022",
    assetsInlineLimit: 4096,
  },
});
