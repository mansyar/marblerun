import fs from "node:fs";
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const rootDir = path.dirname(fileURLToPath(import.meta.url));

function computeGlbVersions(): Record<string, string> {
  const out: Record<string, string> = {};
  const modelsDir = path.resolve(rootDir, "../assets/models");
  if (!fs.existsSync(modelsDir)) return out;
  for (const name of fs.readdirSync(modelsDir)) {
    if (!name.endsWith(".glb")) continue;
    const buf = fs.readFileSync(path.join(modelsDir, name));
    out[name] = crypto.createHash("sha256").update(buf).digest("hex").slice(0, 8);
  }
  return out;
}

export default defineConfig({
  base: "/",
  define: {
    __GLB_VERSIONS__: JSON.stringify(computeGlbVersions()),
  },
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
  esbuild: {
    // String form makes Vite skip loadTsconfigJsonForFile so ../tsconfig.json (which extends gitignored ./.clay/types/tsconfig.json) is not loaded on CI.
    tsconfigRaw: JSON.stringify({
      compilerOptions: {
        target: "ES2022",
        useDefineForClassFields: true,
        strict: true,
        isolatedModules: true,
      },
    }),
  },
  build: {
    outDir: "dist",
    target: "es2022",
    assetsInlineLimit: 4096,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ["three"],
        },
      },
    },
  },
});
