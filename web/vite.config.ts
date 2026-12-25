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
