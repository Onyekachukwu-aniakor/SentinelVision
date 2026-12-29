import { sentryVitePlugin } from "@sentry/bundler-plugins/vite";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// Lets the WASM fallback use several threads. Keep in step with vercel.json.
const headers = {
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "credentialless",
};

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    // Makes errors from the live site readable in Sentry. Uploads source maps only when
    // SENTRY_AUTH_TOKEN is set, and never publishes them. Must stay last.
    sentryVitePlugin({
      org: "sentinelvision",
      project: "sentinelvision-client",
      sourcemaps: { delete: true },
      telemetry: false,
      // Would send the commit history, with email addresses.
      release: { setCommits: false },
      // A failed upload should not stop a deploy.
      errorHandler: (error) => console.warn("Could not upload source maps:", error.message),
    }),
  ],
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
