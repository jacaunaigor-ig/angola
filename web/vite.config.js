import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react({ jsxRuntime: "automatic" })],
  esbuild: { jsx: "automatic" },
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8000",
        changeOrigin: true,
        configure(proxy) {
          proxy.on("error", (_err, _req, res) => {
            if (res && !res.headersSent) {
              res.writeHead(502, { "Content-Type": "application/json" });
            }
            if (res && !res.writableEnded) {
              res.end(
                JSON.stringify({
                  detail: "API indisponível em http://127.0.0.1:8000. A sala sozinha não basta: na pasta do projecto corra «python scripts/iniciar_local.py» (Windows: iniciar_local.bat), que arranca a API e a sala.",
                }),
              );
            }
          });
        },
      },
      "/health": {
        target: "http://127.0.0.1:8000",
        changeOrigin: true,
      },
    },
  },
});
