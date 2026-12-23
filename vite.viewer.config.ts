// Builds the clothes catalog viewer (src/viewer/catalog.ts) as one script for the catalog page.
import { defineConfig } from "vite";
export default defineConfig({
  publicDir: false,
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  build: { lib: { entry: "src/viewer/catalog.ts", name: "Wardrobe", formats: ["iife"], fileName: () => "wardrobe.js" }, outDir: process.env.VIEWER_OUT ?? "dist-viewer", emptyOutDir: true, minify: true },
});
