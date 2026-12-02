import { defineConfig } from "vite";

export default defineConfig({
  // Relative paths so the game works from any folder, e.g. ktairou.github.io/driving-game/
  base: "./",
  // Stamped onto the vehicle files' addresses (car/carModel.js), so a new
  // upload is always fetched rather than an old copy the browser kept.
  define: { __BUILD__: JSON.stringify(String(Date.now())) },
  build: {
    target: "es2020",
    chunkSizeWarningLimit: 6000,
  },
  server: {
    port: 5173,
  },
});
