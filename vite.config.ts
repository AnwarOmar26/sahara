import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
export default defineConfig({
  plugins: [react(), tailwind()],
  build: { outDir: "dist", emptyOutDir: true },
  server: {
    proxy: {
      "/socket.io": { target: "http://localhost:5050", ws: true },
      "/api": "http://localhost:5050",
    },
  },
});
