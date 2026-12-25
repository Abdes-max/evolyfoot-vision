import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Les pages construites sont livrées dans le paquet Python, qui les sert avec l'API.
export default defineConfig({
  plugins: [react()],
  build: { outDir: "../src/evolyvision/static", emptyOutDir: true },
  server: { proxy: { "/api": "http://127.0.0.1:8200" } },
});
