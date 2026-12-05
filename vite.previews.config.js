// The look previews (docs/preview-plan.md), built on their own after the game
// (npm run build) into dist/previews/, so the game's own build is untouched.
// They load the game's assets from ../assets/. In development the game's dev
// server serves them too: http://localhost:5173/previews/
import { defineConfig } from "vite";
import { resolve } from "node:path";

const here = (p) => resolve(import.meta.dirname, p);

export default defineConfig({
  root: here("previews"),
  base: "./",
  publicDir: false,
  define: { __BUILD__: JSON.stringify(String(Date.now())) },
  build: {
    outDir: here("dist/previews"),
    emptyOutDir: true,
    target: "es2020",
    chunkSizeWarningLimit: 8000,
    rolldownOptions: {
      input: {
        index: here("previews/index.html"),
        a: here("previews/a.html"),
        b: here("previews/b.html"),
        c: here("previews/c.html"),
        d: here("previews/d.html"),
        e: here("previews/e.html"),
        f: here("previews/f.html"),
        g: here("previews/g.html"),
        h: here("previews/h.html"),
        pa: here("previews/pa.html"),
        pg: here("previews/pg.html"),
        ph: here("previews/ph.html"),
      },
    },
  },
});
