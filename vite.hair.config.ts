// Builds the salon's hair catalog viewer (src/viewer/hairCatalog.ts) as one script for the catalog page.
import { defineConfig } from "vite";
export default defineConfig({
  publicDir: false,
  build: { lib: { entry: "src/viewer/hairCatalog.ts", name: "HairCatalog", formats: ["iife"], fileName: () => "hair.js" }, outDir: process.env.VIEWER_OUT ?? "dist-hair", emptyOutDir: true, minify: true },
});
