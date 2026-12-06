import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  root: "app",
  base: "./",
  plugins: [react()],
  define: { global: "globalThis", "process.env": {} },
  build: { outDir: "../dist", emptyOutDir: true, target: "es2022", chunkSizeWarningLimit: 1500 },
  server: { port: 5173, strictPort: true, fs: { allow: [".."] } },
});
