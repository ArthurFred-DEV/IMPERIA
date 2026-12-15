import { fileURLToPath, URL } from "node:url";

import { defineConfig } from "vite";

export default defineConfig({
  resolve: {
    alias: {
      "@imperia/shared": fileURLToPath(new URL("../../packages/shared/src/index.ts", import.meta.url))
    }
  },
  server: {
    host: "0.0.0.0",
    port: 5173,
    proxy: {
      "/api": {
        // No Docker, compose.yml fornece "http://backend:3000". Fora dele,
        // o backend local fica em localhost:3000.
        target: process.env.BACKEND_INTERNAL_URL || "http://localhost:3000",
        changeOrigin: true,
        secure: false
      }
    }
  }
});
