import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// Lets the WASM fallback use several threads. Keep in step with vercel.json.
const headers = {
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "credentialless",
};

export default defineConfig({
  plugins: [react(), tailwindcss()],
  worker: { format: "es" },
  optimizeDeps: {
    include: ["@techstark/opencv-js"],
    // Pre-bundling would break the paths to the runtime's own files.
    exclude: ["onnxruntime-web"],
  },
  server: {
    headers,
    proxy: { "/api": "http://localhost:4000" },
  },
  preview: { headers },
  test: { environment: "jsdom" },
});
